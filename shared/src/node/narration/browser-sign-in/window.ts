import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import type { BrowserLaunch } from "@/shared/src/node/copilot/page/devtools.ts";

const DONE_CHECK_MS = 500;

/** Asks a browser to close its windows as the user would, which lets it save its cookies; a kill would lose them. */
function askToClose(browser: ChildProcess) {
  if (process.platform !== NodePlatform.WINDOWS) {
    browser.kill("SIGTERM");
    return;
  }

  // Windows has no such signal: without /F, taskkill sends this one process's windows the message their X sends
  spawn("taskkill", ["/PID", String(browser.pid)], {
    stdio: "ignore",
    windowsHide: true
  }).on("error", () => {});
}

/**
 * The browser as an ordinary window, waited for: resolves once it is closed, by the user, by itself or, as soon as
 * `isDone` says so, from here. When `signal` aborts it is ended at once.
 */
export async function browserWindowClosed({
  browser,
  args,
  isDone,
  signal
}: BrowserLaunch & {
  isDone: () => Promise<boolean>;
  signal: AbortSignal;
}) {
  const child = spawn(browser, [...args], {
    stdio: "ignore",
    signal
  });
  const closed = new AbortController();
  async function closeWhenDone() {
    while (!(await isDone())) {
      await sleep(DONE_CHECK_MS, undefined, { signal: closed.signal });
    }

    if (!closed.signal.aborted) {
      askToClose(child);
    }
  }

  // Ends with an abort when the window is closed first
  closeWhenDone().catch(() => {});
  try {
    await once(child, "exit");
  } finally {
    closed.abort();
  }
}
