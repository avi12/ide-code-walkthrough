import { StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import { sessionId } from "@/shared/src/walkthrough/model/brands.ts";

/** The session signal when there is an id. */
export function sessionSignal(text: string | undefined) {
  const id = sessionId(text);
  return (
    id === undefined
      ? []
      : [
          {
            kind: StreamSignalKind.SESSION,
            id
          }
        ]
  ) satisfies readonly StreamSignal[];
}

/** The signal of `kind` that carries `text`, when there is any. */
export function textSignal({
  kind,
  text
}: {
  kind: typeof StreamSignalKind.PROGRESS | typeof StreamSignalKind.TEXT_DELTA | typeof StreamSignalKind.TEXT_BLOCK;
  text: string | undefined;
}) {
  return (
    text === undefined
      ? []
      : [
          {
            kind,
            text
          }
        ]
  ) satisfies readonly StreamSignal[];
}

export function warningOf(message: string | undefined) {
  return (
    message === undefined
      ? []
      : [
          {
            kind: StreamSignalKind.WARNING,
            message
          }
        ]
  ) satisfies readonly StreamSignal[];
}
