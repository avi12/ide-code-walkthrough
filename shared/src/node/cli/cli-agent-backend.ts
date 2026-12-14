import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

import type { AgentBackend, AgentEvent, AgentRequest, AgentRun } from "@/shared/src/agent-contract.ts";
import type { ProcessEnd } from "@/shared/src/agent/run/run-transcript.ts";
import { createRunTranscript } from "@/shared/src/agent/run/run-transcript.ts";
import { ProcessEndKind } from "@/shared/src/agent/run/run-transcript.ts";
import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { spawnPlan } from "@/shared/src/node/agents/executable-locator.ts";

import type { HeadlessCliTool } from "./cli-commands.ts";
import {
  CLI_DISPLAY_NAMES,
  cliInput,
  cliInvocation,
  cliParser,
  executableName,
  pathWithoutWindowsApps
} from "./cli-commands.ts";

const MAX_STDERR_LENGTH = 4000;
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g");

/** Keeps the end of the CLI's stderr, without color codes, to explain a failed run. */
export function createStderrTail() {
  let buffer = "";
  return {
    append(chunk: string) {
      buffer = (buffer + chunk.replace(ANSI_ESCAPE, "")).slice(-MAX_STDERR_LENGTH);
    },
    text: () => buffer
  };
}

/** The environment for the child, with the Store aliases left off PATH when the CLI cannot start them. */
export function childEnvironment({
  parent,
  extra,
  isWindowsAppsHidden,
  isWindows,
  delimiter
}: {
  parent: NodeJS.ProcessEnv;
  extra: Readonly<Record<string, string>>;
  isWindowsAppsHidden: boolean;
  isWindows: boolean;
  delimiter: string;
}) {
  const environment: NodeJS.ProcessEnv = {
    ...parent,
    ...extra
  };
  if (!isWindowsAppsHidden || !isWindows) {
    return environment;
  }

  const pathKey = Object.keys(environment).find(key => key.toLowerCase() === "path") ?? "PATH";
  environment[pathKey] = pathWithoutWindowsApps({
    path: environment[pathKey] ?? "",
    separator: delimiter
  });
  return environment;
}

/** Kills the child and everything it started, by pid only: never by program name. */
export function killTree(child: ChildProcess) {
  const pid = child.pid;
  if (pid === undefined) {
    return;
  }

  if (process.platform === NodePlatform.WINDOWS) {
    const killer = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true
    });
    killer.on("error", () => child.kill());
    return;
  }

  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

interface RunContext {
  readonly tool: HeadlessCliTool;
  readonly executable: string | undefined;
  readonly request: AgentRequest;
  readonly onEvent: (event: AgentEvent) => void;
}

function execute({
  context,
  isCancelled,
  adopt
}: {
  context: RunContext;
  isCancelled: () => boolean;
  adopt: (child: ChildProcess) => void;
}) {
  const { tool, request, onEvent } = context;
  const name = CLI_DISPLAY_NAMES[tool];
  const transcript = createRunTranscript();
  function emit(events: readonly AgentEvent[]) {
    for (const item of events) {
      onEvent(item);
    }
  }
  const isWindows = process.platform === NodePlatform.WINDOWS;
  const invocation = cliInvocation({
    tool,
    options: {
      resume: request.resumeSessionId,
      model: request.model,
      effort: request.effort
    }
  });
  const plan = spawnPlan({
    executable: context.executable ?? executableName(tool),
    args: invocation.arguments,
    isWindows
  });
  if ("error" in plan) {
    emit(
      transcript.end({
        kind: ProcessEndKind.LAUNCH_FAILED,
        message: `Could not start ${name}: ${plan.error}`
      })
    );
    return;
  }

  const stderr = createStderrTail();
  const parser = cliParser({
    tool,
    projectRoot: request.projectRoot
  });
  let child: ChildProcess;
  try {
    child = spawn(plan.command, [...plan.args], {
      cwd: request.projectRoot,
      env: childEnvironment({
        parent: process.env,
        extra: invocation.environment,
        isWindowsAppsHidden: invocation.isWindowsAppsHidden,
        isWindows,
        delimiter: isWindows ? ";" : ":"
      }),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      windowsVerbatimArguments: plan.isVerbatim,
      detached: !isWindows
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    emit(
      transcript.end({
        kind: ProcessEndKind.LAUNCH_FAILED,
        message: `Could not start ${name}: ${reason}`
      })
    );
    return;
  }
  adopt(child);

  let launchFailure: string | undefined;
  let exitCode: number | undefined;
  let isLinesClosed = false;
  let isEnded = false;
  function endOfProcess() {
    if (launchFailure !== undefined) {
      return {
        kind: ProcessEndKind.LAUNCH_FAILED,
        message: `Could not start ${name}: ${launchFailure}`
      } satisfies ProcessEnd;
    }

    if (isCancelled()) {
      return { kind: ProcessEndKind.CANCELLED } satisfies ProcessEnd;
    }

    return {
      kind: ProcessEndKind.EXITED,
      code: exitCode ?? -1,
      stderrTail: stderr.text()
    } satisfies ProcessEnd;
  }

  function finish() {
    const isReady = (exitCode !== undefined || launchFailure !== undefined) && isLinesClosed;
    if (isEnded || !isReady) {
      return;
    }

    isEnded = true;
    emit(transcript.end(endOfProcess()));
  }

  child.on("error", error => {
    launchFailure = error.message;
    isLinesClosed = true;
    finish();
  });
  child.on("close", code => {
    exitCode = code ?? -1;
    finish();
  });

  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (chunk: string) => stderr.append(chunk));
  child.stdin?.on("error", () => undefined);
  child.stdin?.end(
    cliInput({
      tool,
      prompt: request.prompt
    }),
    "utf8"
  );

  if (child.stdout === null) {
    isLinesClosed = true;
    return;
  }

  child.stdout.setEncoding("utf8");
  const lines = createInterface({
    input: child.stdout,
    crlfDelay: Infinity
  });
  lines.on("line", line => emit(parser.parse(line).flatMap(signal => transcript.accept(signal))));
  lines.on("close", () => {
    isLinesClosed = true;
    finish();
  });
}

/** Runs one agent CLI as a child process: prompt on stdin, JSON lines on stdout. */
export function createCliBackend({
  tool,
  executable
}: {
  tool: HeadlessCliTool;
  executable: () => string | undefined;
}) {
  return {
    agent: tool,
    start({ request, onEvent }: { request: AgentRequest; onEvent: (event: AgentEvent) => void }) {
      let isCancelled = false;
      let current: ChildProcess | undefined;
      execute({
        context: {
          tool,
          executable: executable(),
          request,
          onEvent
        },
        isCancelled: () => isCancelled,
        adopt(child) {
          current = child;

          if (isCancelled) {
            killTree(child);
          }
        }
      });
      return {
        cancel() {
          isCancelled = true;

          if (current !== undefined) {
            killTree(current);
          }
        }
      } satisfies AgentRun;
    }
  } satisfies AgentBackend;
}
