// Newline-delimited JSON-RPC over an agent's stdin and stdout.
import { createInterface } from "node:readline";

import type { AcpReply } from "@/shared/src/node/acp/client/acp-incoming.ts";
import type { JsonObject } from "@/shared/src/node/stream-parsers/json-lines.ts";

import { AcpMessageKind, parseAcpMessage } from "./acp-message.ts";
import type { AcpMessage, RpcId, RpcOutcome } from "./acp-message.ts";

/** The `ok` of a wait that ended because the agent's process did. */
export const EXITED = "exited";

type Waited = RpcOutcome | { readonly ok: typeof EXITED };

type Notification = Extract<AcpMessage, { kind: typeof AcpMessageKind.NOTIFICATION }>;
type Request = Extract<AcpMessage, { kind: typeof AcpMessageKind.REQUEST }>;

export type AcpChannel = ReturnType<typeof openAcpChannel>;

/** Sends requests and notifications, matches responses to them, and hands over what the agent sends itself. */
export function openAcpChannel({
  input,
  output,
  onNotification,
  onRequest
}: {
  input: NodeJS.ReadableStream;
  output: NodeJS.WritableStream;
  onNotification: (notification: Notification) => void;
  onRequest: (request: Request) => AcpReply;
}) {
  let nextId = 1;
  let isClosed = false;
  const pending = new Map<RpcId, (waited: Waited) => void>();

  function write(message: JsonObject) {
    if (!isClosed) {
      output.write(`${JSON.stringify(message)}\n`);
    }
  }

  function answer(request: Request) {
    const reply = onRequest(request);
    write(
      reply.ok
        ? {
            jsonrpc: "2.0",
            id: request.id,
            result: reply.result
          }
        : {
            jsonrpc: "2.0",
            id: request.id,
            error: {
              code: reply.code,
              message: reply.message
            }
          }
    );
  }

  function receive(line: string) {
    const message = parseAcpMessage(line);
    if (message === undefined) {
      return;
    }

    switch (message.kind) {
      case AcpMessageKind.RESPONSE: {
        const resolve = pending.get(message.id);
        pending.delete(message.id);
        resolve?.(message.outcome);
        return;
      }
      case AcpMessageKind.NOTIFICATION:
        onNotification(message);
        return;
      case AcpMessageKind.REQUEST:
        answer(message);
        return;
    }
  }

  function close() {
    isClosed = true;
    for (const resolve of pending.values()) {
      resolve({ ok: EXITED });
    }

    pending.clear();
  }

  output.on("error", () => undefined);
  const lines = createInterface({
    input,
    crlfDelay: Infinity
  });
  lines.on("line", receive);
  lines.on("close", close);

  return {
    request({ method, params }: { method: string; params: JsonObject }) {
      if (isClosed) {
        return Promise.resolve<Waited>({ ok: EXITED });
      }

      const id = nextId++;
      return new Promise<Waited>(resolve => {
        pending.set(id, resolve);
        write({
          jsonrpc: "2.0",
          id,
          method,
          params
        });
      });
    },
    notify({ method, params }: { method: string; params: JsonObject }) {
      write({
        jsonrpc: "2.0",
        method,
        params
      });
    }
  };
}
