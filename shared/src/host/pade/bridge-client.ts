import net from "node:net";

import { createLineSplitter, failed, prepareReply, runExchange } from "@/shared/src/node/index.ts";
import type { BridgeConnection, BridgeLink, PadeEndpoint, PadeReplyOutcome } from "@/shared/src/node/index.ts";
import { PreparedReplyKind } from "@/shared/src/node/pade/bridge/bridge-exchange.ts";
import { PadeReplyOutcomeKind } from "@/shared/src/node/pade/types.ts";

/** How long to keep retrying a pipe that cannot be opened (PADE re-arms it between clients). */
const BUSY_RETRY_WINDOW_MS = 2_000;
const BUSY_RETRY_INTERVAL_MS = 50;
/** PADE pastes the reply, lets the composer settle, then re-sends Enter until the agent works: several seconds. */
const EXCHANGE_TIMEOUT_MS = 40_000;

function pause(milliseconds: number) {
  return new Promise<void>(resolve => {
    setTimeout(resolve, milliseconds);
  });
}

function connectOnce(endpoint: PadeEndpoint) {
  return new Promise<net.Socket | undefined>(resolve => {
    const socket = net.createConnection(endpoint);
    socket.once("connect", () => {
      resolve(socket);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(undefined);
    });
  });
}

/** Opens the endpoint, retrying within the window; undefined means nothing listens (PADE closed the bridge or quit). */
async function open({ endpoint, isWindows }: { endpoint: PadeEndpoint; isWindows: boolean }) {
  const deadline = Date.now() + BUSY_RETRY_WINDOW_MS;
  for (;;) {
    const socket = await connectOnce(endpoint);
    const shouldRetry = socket === undefined && isWindows && Date.now() < deadline;
    if (!shouldRetry) {
      return socket;
    }

    await pause(BUSY_RETRY_INTERVAL_MS);
  }
}

/** Lines in, lines out, over one socket. A line past the cap or a socket error ends the read with a rejection. */
function connectionOf(socket: net.Socket) {
  const splitter = createLineSplitter();
  const lines: string[] = [];
  let waiting:
    | {
        resolve: (line: string | undefined) => void;
        reject: (error: Error) => void;
      }
    | undefined;
  let isEnded = false;
  let failure: Error | undefined;

  function settle() {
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
  }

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
  } satisfies BridgeConnection;
}

let nextRequestId = 1;

/** Types a reply into the PADE agent session over PADE's IDE bridge; one connection per reply. Never logs the token. */
export async function sendToBridge({ link, text, isWindows }: { link: BridgeLink; text: string; isWindows: boolean }) {
  const prepared = prepareReply({
    link,
    text,
    isWindows
  });
  if (prepared.kind === PreparedReplyKind.REFUSED) {
    return prepared.outcome;
  }

  const socket = await open({
    endpoint: link.endpoint,
    isWindows
  });
  if (socket === undefined) {
    return { kind: PadeReplyOutcomeKind.SESSION_GONE } satisfies PadeReplyOutcome;
  }

  const requestId = nextRequestId;
  nextRequestId += 1;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<PadeReplyOutcome>(resolve => {
    timer = setTimeout(() => {
      resolve(failed(`PADE did not answer in ${EXCHANGE_TIMEOUT_MS / 1000} seconds`));
    }, EXCHANGE_TIMEOUT_MS);
  });
  const exchange = runExchange({
    connection: connectionOf(socket),
    link,
    text: prepared.text,
    requestId
  }).catch((error: unknown) =>
    failed(`The PADE bridge broke: ${error instanceof Error ? error.name : "unknown error"}`)
  );
  try {
    return await Promise.race([exchange, timeout]);
  } finally {
    clearTimeout(timer);
    socket.destroy();
  }
}
