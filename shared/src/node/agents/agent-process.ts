import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";

import { IS_WINDOWS } from "@/shared/src/host/os-audio/system/platform.ts";
// The child process of an agent, whichever protocol it speaks: how it starts, what it says on stderr, how it is ended.
import { errorText } from "@/shared/src/text.ts";

import { spawnPlan } from "./executable-locator.ts";

const MAX_STDERR_LENGTH = 4000;
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g");
const WINDOWS_PATH_DELIMITER = ";";

/** Keeps the end of an agent's stderr, without color codes, to explain a failed run. */
export function createStderrTail() {
  let buffer = "";
  return {
    append(chunk: string) {
      buffer = (buffer + chunk.replace(ANSI_ESCAPE, "")).slice(-MAX_STDERR_LENGTH);
    },
    text: () => buffer
  };
}

/** The environment for the child, with the Store aliases left off PATH when the agent cannot start them. */
export function childEnvironment({
  parent,
  extra,
  isWindowsAppsHidden,
  isWindows
}: {
  parent: NodeJS.ProcessEnv;
  extra: Readonly<Record<string, string>>;
  isWindowsAppsHidden: boolean;
  isWindows: boolean;
}) {
  const environment: NodeJS.ProcessEnv = {
    ...parent,
    ...extra
  };
  if (!isWindowsAppsHidden || !isWindows) {
    return environment;
  }

  const pathKey = Object.keys(environment).find(key => key.toLowerCase() === "path") ?? "PATH";
  environment[pathKey] = (environment[pathKey] ?? "")
    .split(WINDOWS_PATH_DELIMITER)
    .filter(entry => !entry.toLowerCase().includes("windowsapps"))
    .join(WINDOWS_PATH_DELIMITER);
  return environment;
}

/** Kills the child and everything it started, by pid only: never by program name. */
export function killTree(child: ChildProcess) {
  const pid = child.pid;
  if (pid === undefined) {
    return;
  }

  if (IS_WINDOWS) {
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

export function launchFailure({ name, reason }: { name: string; reason: string }) {
  return `Could not start ${name}: ${reason}`;
}

/** Starts the agent called `name` with its streams piped as text; `error` is the message when it cannot be started. */
export function startAgentProcess({
  name,
  executable,
  args,
  env,
  projectRoot,
  isWindowsAppsHidden = false
}: {
  name: string;
  executable: string;
  args: readonly string[];
  env: Readonly<Record<string, string>>;
  projectRoot: string;
  isWindowsAppsHidden?: boolean;
}) {
  const plan = spawnPlan({
    executable,
    args,
    isWindows: IS_WINDOWS
  });
  if ("error" in plan) {
    return {
      error: launchFailure({
        name,
        reason: plan.error
      })
    };
  }

  try {
    const child = spawn(plan.command, [...plan.args], {
      cwd: projectRoot,
      env: childEnvironment({
        parent: process.env,
        extra: env,
        isWindowsAppsHidden,
        isWindows: IS_WINDOWS
      }),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      windowsVerbatimArguments: plan.isVerbatim,
      detached: !IS_WINDOWS
    });
    const stderr = createStderrTail();
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => stderr.append(chunk));
    return {
      child,
      stderr
    };
  } catch (error) {
    return {
      error: launchFailure({
        name,
        reason: errorText(error)
      })
    };
  }
}
