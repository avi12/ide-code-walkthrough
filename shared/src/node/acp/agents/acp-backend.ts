import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";

import type { AcpAgentId, AgentBackend, AgentEvent, AgentRequest, AgentRun } from "@/shared/src/agent-contract.ts";
import { acpNameOf } from "@/shared/src/agent-contract.ts";
import { createRunTranscript } from "@/shared/src/agent/run/run-transcript.ts";
import { ProcessEndKind, StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { AcpClient } from "@/shared/src/node/acp/client/acp-client.ts";
import type { AcpClientInfo } from "@/shared/src/node/acp/client/acp-client.ts";
import { AcpFailureReason, AcpStopReason } from "@/shared/src/node/acp/client/acp-client.ts";
import { AcpOutcomeKind } from "@/shared/src/node/acp/client/acp-client.ts";
import { scopedFileReader } from "@/shared/src/node/acp/client/acp-files.ts";
import type { AcpServer } from "@/shared/src/node/acp/wire/acp-config.ts";
import { spawnPlan } from "@/shared/src/node/agents/executable-locator.ts";
import { childEnvironment, createStderrTail, killTree } from "@/shared/src/node/cli/cli-agent-backend.ts";
import { createProjectScope } from "@/shared/src/node/project-scope.ts";

const CANCEL_GRACE_MS = 3000;
const MAX_FILE_BYTES = 1_000_000;
const MAX_ERROR_LENGTH = 400;

export const ACP_CLIENT_INFO: AcpClientInfo = {
  name: "ide-code-walkthrough",
  title: "Code Walkthrough",
  version: "0.1.0"
};

/** One running agent process and the client talking to it. */
function acpProcessOf({ child, client, projectRoot }: { child: ChildProcess; client: AcpClient; projectRoot: string }) {
  const stderr = createStderrTail();
  let isAlive = true;
  child.on("close", () => {
    isAlive = false;
  });
  child.on("error", () => {
    isAlive = false;
  });
  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (chunk: string) => stderr.append(chunk));
  return {
    child,
    client,
    projectRoot,
    stderr,
    isRunning: () => isAlive,
    kill() {
      killTree(child);
    }
  };
}

type AcpProcess = ReturnType<typeof acpProcessOf>;

export const LaunchKind = {
  LAUNCHED: "launched",
  FAILED: "failed"
} as const;

type Launched =
  | {
      readonly kind: typeof LaunchKind.LAUNCHED;
      readonly process: AcpProcess;
    }
  | {
      readonly kind: typeof LaunchKind.FAILED;
      readonly message: string;
    };

function launchedOf(running: AcpProcess) {
  return {
    kind: LaunchKind.LAUNCHED,
    process: running
  } satisfies Launched;
}

function failedLaunch(message: string) {
  return {
    kind: LaunchKind.FAILED,
    message
  } satisfies Launched;
}

/** Starts the agent process of `server` in `projectRoot`. */
function launch({
  server,
  executable,
  projectRoot
}: {
  server: AcpServer;
  executable: string | undefined;
  projectRoot: string;
}) {
  const isWindows = process.platform === NodePlatform.WINDOWS;
  const plan = spawnPlan({
    executable: executable ?? server.command,
    args: server.args,
    isWindows
  });
  if ("error" in plan) {
    return failedLaunch(`Could not start ${server.name}: ${plan.error}`);
  }

  let child: ChildProcess;
  try {
    child = spawn(plan.command, [...plan.args], {
      cwd: projectRoot,
      env: childEnvironment({
        parent: process.env,
        extra: server.env,
        isWindowsAppsHidden: false,
        isWindows,
        delimiter: isWindows ? ";" : ":"
      }),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      windowsVerbatimArguments: plan.isVerbatim,
      detached: !isWindows
    });
  } catch (error) {
    return failedLaunch(`Could not start ${server.name}: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (child.stdin === null || child.stdout === null) {
    killTree(child);
    return failedLaunch(`Could not start ${server.name}: no standard streams`);
  }

  child.stdout.setEncoding("utf8");
  const client = new AcpClient({
    input: child.stdout,
    output: child.stdin,
    files: scopedFileReader(
      createProjectScope({
        root: projectRoot,
        maxFileBytes: MAX_FILE_BYTES
      })
    ),
    projectRoot,
    clientInfo: ACP_CLIENT_INFO
  });
  return launchedOf(
    acpProcessOf({
      child,
      client,
      projectRoot
    })
  );
}

/** The agent processes that are running: one per conversation, so a different session means a new process. */
export function createAcpProcessPool() {
  const live = new Map<AcpAgentId, AcpProcess>();
  return {
    acquire({
      agent,
      server,
      executable,
      request
    }: {
      agent: AcpAgentId;
      server: AcpServer;
      executable: string | undefined;
      request: AgentRequest;
    }) {
      const existing = live.get(agent);
      const isSameConversation =
        existing !== undefined &&
        existing.isRunning() &&
        existing.projectRoot === request.projectRoot &&
        existing.client.session === request.resumeSessionId;
      if (existing !== undefined && isSameConversation) {
        return launchedOf(existing);
      }

      existing?.kill();
      const started = launch({
        server,
        executable,
        projectRoot: request.projectRoot
      });
      if (started.kind === LaunchKind.LAUNCHED) {
        live.set(agent, started.process);
      }

      return started;
    },
    dispose() {
      for (const running of live.values()) {
        running.kill();
      }

      live.clear();
    }
  };
}

/** The agent processes made by `createAcpProcessPool`. */
export type AcpProcessPool = ReturnType<typeof createAcpProcessPool>;

/** Runs one ACP agent from the shared config; every answer goes through the same transcript as the CLIs'. */
export function createAcpBackend({
  agent,
  server,
  executable,
  pool
}: {
  agent: AcpAgentId;
  server: () => AcpServer | undefined;
  executable: () => string | undefined;
  pool: AcpProcessPool;
}) {
  return {
    agent,
    start({ request, onEvent }: { request: AgentRequest; onEvent: (event: AgentEvent) => void }) {
      const transcript = createRunTranscript();
      let isCancelled = false;
      let graceTimer: ReturnType<typeof setTimeout> | undefined;
      function emit(events: readonly AgentEvent[]) {
        for (const event of events) {
          onEvent(event);
        }
      }

      function conclude({ outcome, live }: { outcome: Awaited<ReturnType<AcpClient["prompt"]>>; live: AcpProcess }) {
        if (isCancelled) {
          emit(transcript.end({ kind: ProcessEndKind.CANCELLED }));
          return;
        }

        if (outcome.kind === AcpOutcomeKind.COMPLETED) {
          emit(
            outcome.stopReason === AcpStopReason.REFUSAL
              ? transcript.accept({
                  kind: StreamSignalKind.FAILURE,
                  message: "The agent declined to answer"
                })
              : transcript.accept({
                  kind: StreamSignalKind.RESULT,
                  text: undefined
                })
          );
          return;
        }

        const tail = live.stderr.text().trim().slice(-MAX_ERROR_LENGTH);
        const isExit = outcome.reason === AcpFailureReason.AGENT_EXITED && tail !== "";
        emit(
          transcript.accept({
            kind: StreamSignalKind.FAILURE,
            message: isExit ? `${outcome.message}: ${tail}` : outcome.message
          })
        );
      }

      const found = server();
      if (found === undefined) {
        const name = acpNameOf(agent) ?? agent;
        emit(
          transcript.end({
            kind: ProcessEndKind.LAUNCH_FAILED,
            message: `${name} is no longer in the ACP agent list (~/.jetbrains/acp.json)`
          })
        );
        return { cancel: () => undefined } satisfies AgentRun;
      }

      const launched = pool.acquire({
        agent,
        server: found,
        executable: executable(),
        request
      });
      if (launched.kind === LaunchKind.FAILED) {
        emit(
          transcript.end({
            kind: ProcessEndKind.LAUNCH_FAILED,
            message: launched.message
          })
        );
        return { cancel: () => undefined } satisfies AgentRun;
      }

      const live = launched.process;
      void live.client
        .prompt({
          text: request.prompt,
          resumeSessionId: request.resumeSessionId,
          model: request.model,
          onSignal: signal => emit(transcript.accept(signal))
        })
        .then(outcome => {
          clearTimeout(graceTimer);
          conclude({
            outcome,
            live
          });

          if (outcome.kind === AcpOutcomeKind.FAILED) {
            live.kill();
          }
        });
      return {
        cancel() {
          isCancelled = true;
          live.client.cancel();
          graceTimer = setTimeout(() => {
            live.kill();
          }, CANCEL_GRACE_MS);
          graceTimer.unref();
        }
      } satisfies AgentRun;
    }
  } satisfies AgentBackend;
}
