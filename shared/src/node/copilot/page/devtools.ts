import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { Readable, Writable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";

import { z } from "zod";

// A browser this process starts and drives over the DevTools protocol's pipe, so no port is opened.
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";

/** Ends each message on the pipe. */
const MESSAGE_END = "\0";
const CLOSE_TIMEOUT_MS = 5_000;
const DONE_CHECK_MS = 500;
const GONE = "The browser closed";

const messageSchema = z.object({
  id: z.number().optional(),
  method: z.string().optional(),
  params: z.unknown().optional(),
  result: z.unknown().optional(),
  error: z.object({ message: z.string() }).optional()
});

export interface DevtoolsCommand {
  readonly method: string;
  readonly params?: Readonly<Record<string, unknown>>;
  /** The attached page the command is for; the browser itself when absent. */
  readonly sessionId?: string;
}

export interface DevtoolsEvent {
  readonly method: string;
  readonly params: unknown;
}

export interface Devtools {
  send(command: DevtoolsCommand): Promise<unknown>;
  onEvent(listener: (event: DevtoolsEvent) => void): void;
  /** Resolves once the browser has exited. */
  close(): Promise<void>;
}

export interface BrowserLaunch {
  readonly browser: string;
  readonly args: readonly string[];
}

interface Waiting {
  readonly resolve: (result: unknown) => void;
  readonly reject: (error: Error) => void;
}

function parseMessage(text: string) {
  return messageSchema.safeParse(parseJson(text)).data;
}

export function launchDevtools({ browser, args }: BrowserLaunch) {
  const child = spawn(browser, ["--remote-debugging-pipe", ...args], {
    stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
    windowsHide: true
  });
  const [, , , input, output] = child.stdio;
  const hasPipe = input instanceof Writable && output instanceof Readable;
  if (!hasPipe) {
    child.kill();
    throw new Error("The browser gave no DevTools pipe");
  }

  const commands: Writable = input;
  const waiting = new Map<number, Waiting>();
  const listeners: ((event: DevtoolsEvent) => void)[] = [];
  let lastId = 0;
  let buffered = "";
  let isGone = false;

  const exited = new Promise<void>(resolve => {
    function end() {
      isGone = true;
      for (const call of waiting.values()) {
        call.reject(new Error(GONE));
      }
      waiting.clear();
      resolve();
    }

    child.once("exit", end);
    child.once("error", end);
  });

  function receive(text: string) {
    const message = parseMessage(text);
    if (message === undefined) {
      return;
    }

    if (message.method !== undefined) {
      for (const listener of listeners) {
        listener({
          method: message.method,
          params: message.params
        });
      }
      return;
    }

    const { id, error, result } = message;
    const call = id === undefined ? undefined : waiting.get(id);
    if (id === undefined || call === undefined) {
      return;
    }

    waiting.delete(id);

    if (error === undefined) {
      call.resolve(result);
    } else {
      call.reject(new Error(error.message));
    }
  }

  // A browser that dies mid-write is reported by its exit
  commands.on("error", () => {});
  output.setEncoding("utf8");
  output.on("data", (chunk: string) => {
    const parts = (buffered + chunk).split(MESSAGE_END);
    buffered = parts.pop() ?? "";
    for (const part of parts) {
      receive(part);
    }
  });

  function send(command: DevtoolsCommand) {
    if (isGone) {
      return Promise.reject(new Error(GONE));
    }

    lastId += 1;
    const id = lastId;
    return new Promise<unknown>((resolve, reject) => {
      waiting.set(id, {
        resolve,
        reject
      });
      commands.write(
        `${JSON.stringify({
          ...command,
          id
        })}${MESSAGE_END}`
      );
    });
  }

  return {
    send,
    onEvent(listener) {
      listeners.push(listener);
    },
    async close() {
      const timer = setTimeout(() => child.kill(), CLOSE_TIMEOUT_MS);
      // Closing it this way lets the browser save its cookies, which a kill would lose
      send({ method: "Browser.close" }).catch(() => {});
      await exited;
      clearTimeout(timer);
    }
  } satisfies Devtools;
}

/** The browser as an ordinary window, which outlives this process: where the user signs in. */
export function openBrowserWindow({ browser, args }: BrowserLaunch) {
  const child = spawn(browser, [...args], {
    stdio: "ignore",
    detached: true
  });
  child.on("error", () => {});
  child.unref();
}

/** Asks a browser to close its windows as the user would, which lets it save its cookies; a kill would lose them. */
function askToClose({ pid, kill }: { pid: number | undefined; kill: ChildProcess["kill"] }) {
  if (process.platform !== NodePlatform.WINDOWS) {
    kill("SIGTERM");
    return;
  }

  // Windows has no such signal: without /F, taskkill sends this one process's windows the message their X sends
  spawn("taskkill", ["/PID", String(pid)], {
    stdio: "ignore",
    windowsHide: true
  }).on("error", () => {});
}

/**
 * Such a window, waited for: resolves once it is closed, by the user or, as soon as `isDone` says so, by itself. When
 * `signal` aborts it is ended at once.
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
      askToClose({
        pid: child.pid,
        kill: child.kill.bind(child)
      });
    }
  }

  // Ends with an abort when the user closes the window first
  closeWhenDone().catch(() => {});
  try {
    await once(child, "exit");
  } finally {
    closed.abort();
  }
}
