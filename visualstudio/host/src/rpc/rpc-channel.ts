import { brand } from "@ide-code-walkthrough/shared";

import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { errorLine, notificationLine, parseLine, requestLine, resultLine } from "@/visualstudio/host/src/rpc/wire.ts";
import type { RequestId } from "@/visualstudio/host/src/rpc/wire.ts";

/** Where lines go out: stdout in the app, an array in a test. */
export interface LineSink {
  write(line: string): void;
}

/** What answers the other side: a request's result (or a thrown error), or nothing for a notification. */
export interface MessageHandler {
  /** Undefined when the method is unknown. */
  request(call: { method: string; params: JsonObject }): Promise<unknown> | undefined;
  /** False when the method is unknown. */
  notify(call: { method: string; params: JsonObject }): boolean;
}

export type Log = (message: string) => void;

interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
}

export const UNKNOWN_METHOD = "Unknown method";
const LOGGED_LINE_CHARS = 200;
const CLOSED = "The channel closed before the answer came";

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** Both directions of the newline-delimited JSON protocol: ids, pending requests, answers and errors. */
export class RpcChannel {
  readonly #sink: LineSink;
  readonly #log: Log;
  readonly #pending = new Map<RequestId, Pending>();
  readonly #answering = new Set<Promise<void>>();
  #handler: MessageHandler | undefined;
  #lastId = 0;
  #isClosed = false;

  constructor({ sink, log }: { sink: LineSink; log: Log }) {
    this.#sink = sink;
    this.#log = log;
  }

  handleWith(handler: MessageHandler) {
    this.#handler = handler;
  }

  notify({ method, params }: { method: string; params: unknown }) {
    if (!this.#isClosed) {
      this.#sink.write(
        notificationLine({
          method,
          params
        })
      );
    }
  }

  request({ method, params }: { method: string; params: unknown }) {
    if (this.#isClosed) {
      return Promise.reject(new Error(CLOSED));
    }

    this.#lastId += 1;
    const id = brand<RequestId>(this.#lastId);
    const answer = new Promise<unknown>((resolve, reject) => {
      this.#pending.set(id, {
        resolve,
        reject
      });
    });
    this.#sink.write(
      requestLine({
        id,
        method,
        params
      })
    );
    return answer;
  }

  /** One line from the other side; anything malformed is logged and dropped. */
  receive(line: string) {
    if (line.trim() === "") {
      return;
    }

    const message = parseLine(line);
    if (message === undefined) {
      this.#log(`Ignored a malformed line: ${line.slice(0, LOGGED_LINE_CHARS)}`);
      return;
    }

    if (message.kind === "result" || message.kind === "error") {
      this.#settle(message);
      return;
    }

    const { method, params } = message;
    if (message.kind === "notification") {
      const isKnown =
        this.#handler?.notify({
          method,
          params
        }) ?? false;
      if (!isKnown) {
        this.#log(`Ignored the unknown notification ${method}`);
      }

      return;
    }

    const answer = this.#handler?.request({
      method,
      params
    });
    if (answer === undefined) {
      this.#log(`Answered the unknown request ${method} with an error`);
      this.#sink.write(
        errorLine({
          id: message.id,
          error: `${UNKNOWN_METHOD}: ${method}`
        })
      );
      return;
    }

    const answering = this.#answer({
      id: message.id,
      method,
      answer
    });
    this.#answering.add(answering);
    answering.finally(() => {
      this.#answering.delete(answering);
    });
  }

  /** Settles once every request the other side made so far has been answered. */
  async drain() {
    await Promise.all(this.#answering);
  }

  /** Fails every request still waiting; nothing is written afterwards. */
  close() {
    this.#isClosed = true;
    for (const pending of this.#pending.values()) {
      pending.reject(new Error(CLOSED));
    }
    this.#pending.clear();
  }

  async #answer({ id, method, answer }: { id: RequestId; method: string; answer: Promise<unknown> }) {
    try {
      const result = await answer;
      if (!this.#isClosed) {
        this.#sink.write(
          resultLine({
            id,
            result
          })
        );
      }
    } catch (error) {
      this.#log(`${method} failed: ${messageOf(error)}`);

      if (!this.#isClosed) {
        this.#sink.write(
          errorLine({
            id,
            error: messageOf(error)
          })
        );
      }
    }
  }

  #settle(
    message:
      | {
          kind: "result";
          id: RequestId;
          result: unknown;
        }
      | {
          kind: "error";
          id: RequestId;
          error: string;
        }
  ) {
    const pending = this.#pending.get(message.id);
    if (pending === undefined) {
      this.#log(`Ignored an answer to no pending request (${message.id})`);
      return;
    }

    this.#pending.delete(message.id);

    if (message.kind === "result") {
      pending.resolve(message.result);
      return;
    }

    pending.reject(new Error(message.error));
  }
}
