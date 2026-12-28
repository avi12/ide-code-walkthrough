import { createInterface } from "node:readline";

import type { AgentBackend, AgentEvent, AgentRequest, AgentRun } from "@/shared/src/agent-contract.ts";
import { createRunTranscript } from "@/shared/src/agent/run/run-transcript.ts";
import { ProcessEndKind } from "@/shared/src/agent/run/run-transcript.ts";
import { killTree, launchFailure, startAgentProcess } from "@/shared/src/node/agents/agent-process.ts";

import type { HeadlessCliTool } from "./cli-commands.ts";
import { CLI_DISPLAY_NAMES, cliInput, cliInvocation, cliParser } from "./cli-commands.ts";

function runCli({
  tool,
  executable,
  request,
  onEvent
}: {
  tool: HeadlessCliTool;
  executable: string;
  request: AgentRequest;
  onEvent: (event: AgentEvent) => void;
}) {
  const name = CLI_DISPLAY_NAMES[tool];
  const transcript = createRunTranscript();
  function emit(events: readonly AgentEvent[]) {
    for (const item of events) {
      onEvent(item);
    }
  }
  const invocation = cliInvocation({
    tool,
    options: {
      resume: request.resumeSessionId,
      model: request.model,
      effort: request.effort
    }
  });
  const started = startAgentProcess({
    name,
    executable,
    args: invocation.arguments,
    env: invocation.environment,
    projectRoot: request.projectRoot,
    isWindowsAppsHidden: invocation.isWindowsAppsHidden
  });
  if (started.error !== undefined) {
    emit(
      transcript.end({
        kind: ProcessEndKind.LAUNCH_FAILED,
        message: started.error
      })
    );
    return { cancel: () => undefined } satisfies AgentRun;
  }

  const { child, stderr } = started;
  const parser = cliParser({
    tool,
    projectRoot: request.projectRoot
  });
  let isCancelled = false;
  let exitCode: number | undefined;
  let isLinesClosed = false;
  /** Ends the run once the process has exited and its last line was read, whichever comes second. */
  function finish() {
    if (exitCode === undefined || !isLinesClosed) {
      return;
    }

    emit(
      transcript.end(
        isCancelled
          ? { kind: ProcessEndKind.CANCELLED }
          : {
              kind: ProcessEndKind.EXITED,
              code: exitCode,
              stderrTail: stderr.text()
            }
      )
    );
  }

  child.on("error", error =>
    emit(
      transcript.end({
        kind: ProcessEndKind.LAUNCH_FAILED,
        message: launchFailure({
          name,
          reason: error.message
        })
      })
    )
  );
  child.on("close", code => {
    exitCode = code ?? -1;
    finish();
  });
  child.stdin.on("error", () => undefined);
  child.stdin.end(
    cliInput({
      tool,
      prompt: request.prompt
    }),
    "utf8"
  );

  const lines = createInterface({
    input: child.stdout,
    crlfDelay: Infinity
  });
  lines.on("line", line => emit(parser.parse(line).flatMap(signal => transcript.accept(signal))));
  lines.on("close", () => {
    isLinesClosed = true;
    finish();
  });
  return {
    cancel() {
      isCancelled = true;
      killTree(child);
    }
  } satisfies AgentRun;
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
    start: ({ request, onEvent }) =>
      runCli({
        tool,
        executable: executable() ?? tool,
        request,
        onEvent
      })
  } satisfies AgentBackend;
}
