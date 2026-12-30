import type { BridgeLink, PadeReplyOutcome } from "@/shared/src/node/pade/types.ts";

// One bridge conversation over an open connection: handshake, one submit, its reply. No sockets in here.
import {
  failed,
  greetingProblem,
  helloLine,
  isBridgeEndpoint,
  isWithinSizeLimit,
  MAXIMUM_LINE_BYTES,
  parseSubmitReply,
  sanitize,
  submitLine
} from "./bridge-protocol.ts";

/** What the exchange needs of an open connection; `readLine` is undefined once the peer closed. */
export interface BridgeConnection {
  write(text: string): Promise<void>;
  readLine(): Promise<string | undefined>;
}

const LINE_FEED = 0x0a;

/** Cuts a byte stream into lines (without their `\n` or a trailing `\r`); throws past the line-length cap. */
export function createLineSplitter() {
  let pending: Buffer = Buffer.alloc(0);
  function push(chunk: Buffer) {
    const lines: string[] = [];
    let data = Buffer.concat([pending, chunk]);
    let end = data.indexOf(LINE_FEED);
    while (end >= 0) {
      lines.push(data.subarray(0, end).toString("utf8").replace(/\r$/, ""));
      data = data.subarray(end + 1);
      end = data.indexOf(LINE_FEED);
    }

    if (data.length >= MAXIMUM_LINE_BYTES) {
      throw new Error(`PADE sent a line past ${MAXIMUM_LINE_BYTES} bytes`);
    }

    pending = data;
    return lines;
  }
  return { push };
}

export async function runExchange({
  connection,
  link,
  text,
  requestId
}: {
  connection: BridgeConnection;
  link: BridgeLink;
  text: string;
  requestId: number;
}) {
  await connection.write(helloLine(link.token));
  const greetingLine = await connection.readLine();
  if (greetingLine === undefined) {
    return failed("PADE refused the bridge token");
  }

  const problem = greetingProblem(greetingLine);
  if (problem !== undefined) {
    return failed(problem);
  }

  await connection.write(
    submitLine({
      requestId,
      session: link.padeSessionId,
      text
    })
  );
  const replyLine = await connection.readLine();
  if (replyLine === undefined) {
    return failed("PADE closed the connection before answering");
  }

  return parseSubmitReply({
    text: replyLine,
    requestId
  });
}

export const PreparedReplyKind = {
  READY: "ready",
  REFUSED: "refused"
} as const;

type PreparedReply =
  | {
      readonly kind: typeof PreparedReplyKind.READY;
      readonly text: string;
    }
  | {
      readonly kind: typeof PreparedReplyKind.REFUSED;
      readonly outcome: PadeReplyOutcome;
    };

function refused(message: string) {
  return {
    kind: PreparedReplyKind.REFUSED,
    outcome: failed(message)
  } satisfies PreparedReply;
}

/** The text PADE accepts for `text`, or why it will not be sent. */
export function prepareReply({ link, text, isWindows }: { link: BridgeLink; text: string; isWindows: boolean }) {
  const sanitized = sanitize(text);
  if (sanitized === "") {
    return refused("The reply is empty");
  }

  if (!isWithinSizeLimit(sanitized)) {
    return refused("The reply is longer than PADE accepts");
  }

  const isPadeEndpoint = isBridgeEndpoint({
    endpoint: link.endpoint,
    isWindows
  });
  return isPadeEndpoint
    ? ({
        kind: PreparedReplyKind.READY,
        text: sanitized
      } satisfies PreparedReply)
    : refused("The PADE bridge endpoint is not one PADE creates");
}
