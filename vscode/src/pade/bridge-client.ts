import net from "node:net";

import { LineSplitter, prepareReply, runExchange } from "@ide-code-walkthrough/shared/node";
import type { BridgeConnection, BridgeLink, PadeEndpoint, PadeReplyOutcome } from "@ide-code-walkthrough/shared/node";

/** How long to keep retrying a pipe that cannot be opened (PADE re-arms it between clients). */
const BUSY_RETRY_WINDOW_MS = 2_000;
const BUSY_RETRY_INTERVAL_MS = 50;
/** PADE pastes the reply, lets the composer settle, then re-sends Enter until the agent works: several seconds. */
const EXCHANGE_TIMEOUT_MS = 40_000;

const failed = (message: string): PadeReplyOutcome => ({
  kind: "failed",
  message
});
const pause = (milliseconds: number): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, milliseconds);
  });

const connectOnce = (endpoint: PadeEndpoint): Promise<net.Socket | undefined> =>
  new Promise(resolve => {
    const socket = net.createConnection(endpoint);
    socket.once("connect", () => {
      resolve(socket);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(undefined);
    });
  });

/** Opens the endpoint, retrying within the window; undefined means nothing listens (PADE closed the bridge or quit). */
const open = async (endpoint: PadeEndpoint, isWindows: boolean): Promise<net.Socket | undefined> => {
  const deadline = Date.now() + BUSY_RETRY_WINDOW_MS;
  for (;;) {
    const socket = await connectOnce(endpoint);
    const shouldRetry = socket === undefined && isWindows && Date.now() < deadline;
    if (!shouldRetry) {
      return socket;
    }

    await pause(BUSY_RETRY_INTERVAL_MS);
  }
};

/** Lines in, lines out, over one socket. A line past the cap or a socket error ends the read with a rejection. */
const connectionOf = (socket: net.Socket): BridgeConnection => {
  const splitter = new LineSplitter();
  const lines: string[] = [];
  let waiting:
    | {
        resolve: (line: string | undefined) => void;
        reject: (error: Error) => void;
      }
    | undefined;
  let isEnded = false;
  let failure: Error | undefined;

  const settle = (): void => {
    if (waiting === undefined) {
      return;
    }

    const next = lines.shift();
    if (next !== undefined) {
      waiting.resolve(next);
    } else if (failure !== undefined) {
      waiting.reject(failure);
    } else if (isEnded) {
      waiting.resolve(undefined);
    } else {
      return;
    }

    waiting = undefined;
  };

  socket.on("data", (chunk: Buffer) => {
    try {
      lines.push(...splitter.push(chunk));
    } catch (error) {
      failure = error instanceof Error ? error : new Error("PADE sent an unreadable line");
    }
    settle();
  });
  socket.on("end", () => {
    isEnded = true;
    settle();
  });
  socket.on("close", () => {
    isEnded = true;
    settle();
  });
  socket.on("error", error => {
    failure = error;
    settle();
  });

  return {
    write: text =>
      new Promise((resolve, reject) => {
        socket.write(text, "utf8", error => {
          if (error === null || error === undefined) {
            resolve();
          } else {
            reject(error);
          }
        });
      }),
    readLine: () =>
      new Promise((resolve, reject) => {
        waiting = {
          resolve,
          reject
        };
        settle();
      })
  };
};

let nextRequestId = 1;

/** Types a reply into the PADE agent session over PADE's IDE bridge; one connection per reply. Never logs the token. */
export const sendToBridge = async (link: BridgeLink, text: string, isWindows: boolean): Promise<PadeReplyOutcome> => {
  const prepared = prepareReply(link, text, isWindows);
  if (prepared.kind === "refused") {
    return prepared.outcome;
  }

  const socket = await open(link.endpoint, isWindows);
  if (socket === undefined) {
    return { kind: "sessionGone" };
  }

  const requestId = nextRequestId;
  nextRequestId += 1;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<PadeReplyOutcome>(resolve => {
    timer = setTimeout(() => {
      resolve(failed(`PADE did not answer in ${EXCHANGE_TIMEOUT_MS / 1000} seconds`));
    }, EXCHANGE_TIMEOUT_MS);
  });
  const exchange = runExchange(connectionOf(socket), link, prepared.text, requestId).catch(
    (error: unknown): PadeReplyOutcome =>
      failed(`The PADE bridge broke: ${error instanceof Error ? error.name : "unknown error"}`)
  );
  try {
    return await Promise.race([exchange, timeout]);
  } finally {
    clearTimeout(timer);
    socket.destroy();
  }
};
