import { spawn } from "node:child_process";
import { Readable, Writable } from "node:stream";

import { z } from "zod";

// A browser this process starts and drives over the DevTools protocol's pipe, so no port is opened.
import { parseJson } from "@/shared/src/agent/tools/json.ts";

/** Ends each message on the pipe. */
const MESSAGE_END = "\0";
const CLOSE_TIMEOUT_MS = 5_000;
const GONE = "The browser closed";

const messageSchema = z.object({
  id: z.number().optional(),
  result: z.unknown().optional(),
  error: z.object({ message: z.string() }).optional()
});

export interface DevtoolsCommand {
  readonly method: string;
  readonly params?: Readonly<Record<string, unknown>>;
  /** The attached page the command is for; the browser itself when absent. */
  readonly sessionId?: string;
}

export interface Devtools {
  send(command: DevtoolsCommand): Promise<unknown>;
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
    // An event of the browser's has no id, and nothing here listens to them
    const { id, error, result } = parseMessage(text) ?? {};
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
    async close() {
      const timer = setTimeout(() => child.kill(), CLOSE_TIMEOUT_MS);
      // Closing it this way lets the browser save its cookies, which a kill would lose
      send({ method: "Browser.close" }).catch(() => {});
      await exited;
      clearTimeout(timer);
    }
  } satisfies Devtools;
}
