import type { AcpAgentId, AgentBackend, AgentEvent, AgentRequest, AgentRun } from "@/shared/src/agent-contract.ts";
import { acpNameOf } from "@/shared/src/agent-contract.ts";
import { createRunTranscript } from "@/shared/src/agent/run/run-transcript.ts";
import { ProcessEndKind, StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import { AcpClient } from "@/shared/src/node/acp/client/acp-client.ts";
import { AcpFailureReason, AcpStopReason } from "@/shared/src/node/acp/client/acp-client.ts";
import { AcpOutcomeKind } from "@/shared/src/node/acp/client/acp-client.ts";
import { scopedFileReader } from "@/shared/src/node/acp/client/acp-files.ts";
import type { AcpServer } from "@/shared/src/node/acp/wire/acp-config.ts";
import { killTree, startAgentProcess } from "@/shared/src/node/agents/agent-process.ts";
import { createProjectScope } from "@/shared/src/node/project-scope.ts";

const CANCEL_GRACE_MS = 3000;
const MAX_FILE_BYTES = 1_000_000;
const MAX_ERROR_LENGTH = 400;

/** Starts the agent process of `server` in `projectRoot`, and the client talking to it. */
function launch({
  server,
  executable = server.command,
  projectRoot
}: {
  server: AcpServer;
  executable: string | undefined;
  projectRoot: string;
}) {
  const started = startAgentProcess({
    name: server.name,
    executable,
    args: server.args,
    env: server.env,
    projectRoot
  });
  if (started.error !== undefined) {
    return { error: started.error };
  }

  const { child, stderr } = started;
  let isAlive = true;
  function markEnded() {
    isAlive = false;
  }
  child.on("close", markEnded);
  child.on("error", markEnded);
  const client = new AcpClient({
    input: child.stdout,
    output: child.stdin,
    files: scopedFileReader(
      createProjectScope({
        root: projectRoot,
        maxFileBytes: MAX_FILE_BYTES
      })
    ),
    projectRoot
  });
  return {
    client,
    projectRoot,
    stderr,
    isRunning: () => isAlive,
    kill: () => killTree(child)
  };
}

type AcpProcess = Extract<ReturnType<typeof launch>, { readonly client: AcpClient }>;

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
        return existing;
      }

      existing?.kill();
      const started = launch({
        server,
        executable,
        projectRoot: request.projectRoot
      });
      if (started.error === undefined) {
        live.set(agent, started);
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

      function failStart(message: string) {
        emit(
          transcript.end({
            kind: ProcessEndKind.LAUNCH_FAILED,
            message
          })
        );
        return { cancel: () => undefined } satisfies AgentRun;
      }

      const found = server();
      if (found === undefined) {
        return failStart(`${acpNameOf(agent) ?? agent} is no longer in the ACP agent list (~/.jetbrains/acp.json)`);
      }

      const live = pool.acquire({
        agent,
        server: found,
        executable: executable(),
        request
      });
      if (live.error !== undefined) {
        return failStart(live.error);
      }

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
