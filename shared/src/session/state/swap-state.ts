// The chat on screen, as it is handed from one hot swap of the extension to the next
import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
import { createGuard } from "@/shared/src/guard.ts";
import { decodeChat, encodeChat, turnId } from "@/shared/src/index.ts";
import type { ChatId, SessionId } from "@/shared/src/index.ts";
import type { WalkthroughSession } from "@/shared/src/session/walkthrough-session.ts";
import { optionalTextSchema } from "@/shared/src/text.ts";

import type { SessionSnapshot } from "./snapshot.ts";

/** Where the chat on screen waits while a hot swap replaces the code. */
export const SWAP_NAME = "codeWalkthrough.session";
/** Where a running answer waits meanwhile. */
export const RUN_SWAP_NAME = "codeWalkthrough.run";

type KeptRun = NonNullable<ReturnType<WalkthroughSession["handOverRun"]>>;

const keptRunSchema = z.object({
  run: z.looseObject({}),
  streamingText: z.string()
});

/** Whether `value` is a running answer an earlier version kept; the rest of it is that version's own. */
export const isKeptRun = createGuard(z.custom<KeptRun>(value => keptRunSchema.safeParse(value).success));

const optionalNumberSchema = z.number().optional().catch(undefined);

/** What a hot swap left behind: the chat must be readable, anything else is dropped when it is not. */
const swapStateSchema = z.object({
  chatId: z.string(),
  turns: z.string(),
  sessionId: optionalTextSchema,
  turn: optionalNumberSchema,
  stepIndex: optionalNumberSchema
});

export function encodeSwapState({
  snapshot,
  sessionId
}: {
  snapshot: SessionSnapshot;
  sessionId: SessionId | undefined;
}) {
  const { chatId, cursor, turns } = snapshot;
  return chatId === undefined
    ? undefined
    : {
        chatId,
        sessionId,
        turn: cursor?.turn,
        stepIndex: cursor?.stepIndex,
        turns: encodeChat(turns)
      };
}

/** What {@link encodeSwapState} made, or undefined for anything else. */
export function decodeSwapState(value: unknown) {
  const state = swapStateSchema.safeParse(value);
  if (!state.success) {
    return undefined;
  }

  const { chatId, sessionId, turn, stepIndex, turns } = state.data;
  const chat = decodeChat(turns);
  if (!chat.ok) {
    return undefined;
  }

  const cursorTurn = turn === undefined ? undefined : turnId(turn);
  return {
    id: brand<ChatId>(chatId),
    turns: chat.value,
    sessionId: sessionId === undefined ? undefined : brand<SessionId>(sessionId),
    cursor:
      cursorTurn === undefined || stepIndex === undefined
        ? undefined
        : {
            turn: cursorTurn,
            stepIndex
          }
  };
}

export type SwapState = NonNullable<ReturnType<typeof decodeSwapState>>;
