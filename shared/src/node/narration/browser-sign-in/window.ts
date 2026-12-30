import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import type { BrowserLaunch } from "@/shared/src/node/copilot/page/devtools.ts";

import { macPagesClosed } from "./mac-pages.ts";

const DONE_CHECK_MS = 500;
/** How long a browser that is told to end may still save its profile. */
const END_TIMEOUT_MS = 5_000;

/** Asks a browser to close as the user would, which lets it save its cookies; a kill would lose them. */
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

/** Ends a browser nobody waits for any more, by force when it does not. */
function end(browser: ChildProcess) {
  browser.kill();
  setTimeout(() => browser.kill("SIGKILL"), END_TIMEOUT_MS).unref();
}

/** Only where the browser outlives its windows; elsewhere its own exit tells. */
function windowsClosed({ browser, signal }: { browser: ChildProcess; signal: AbortSignal }) {
  const isWatched = process.platform === NodePlatform.MAC_OS && browser.pid !== undefined;
  return isWatched
    ? [
        macPagesClosed({
          processId: browser.pid,
          signal
        })
      ]
    : [];
}

/**
 * The browser as an ordinary window, waited for: resolves once it is closed, by the user, by itself or, as soon as
 * `isDone` says so, from here. When `signal` aborts it is ended, and this rejects once it has: its profile is free then.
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
  signal.throwIfAborted();
  const child = spawn(browser, [...args], { stdio: "ignore" });
  const closed = new AbortController();
  signal.addEventListener("abort", () => end(child), { signal: closed.signal });
  async function untilDone() {
    while (!(await isDone())) {
      await sleep(DONE_CHECK_MS, undefined, { signal: closed.signal });
    }
  }

  async function closeWhenDone() {
    await Promise.any([
      untilDone(),
      ...windowsClosed({
        browser: child,
        signal: closed.signal
      })
    ]);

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

  signal.throwIfAborted();
}
