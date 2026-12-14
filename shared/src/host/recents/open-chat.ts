// The chat on screen, kept as it changes so that it can be shown again after a restart
import type { KeyValueStore } from "@/shared/src/host/recents/recents-store.ts";
import { decodeSwapState, EMPTY_SNAPSHOT } from "@/shared/src/session/index.ts";
import type { WalkthroughSession } from "@/shared/src/session/index.ts";

const OPEN_CHAT_KEY = "codeWalkthrough.openChat";

/** Keeps the chat on screen in `store`, and reads it back after a restart. */
export function createOpenChat(store: KeyValueStore) {
  let seen = EMPTY_SNAPSHOT;

  return {
    /** The chat kept last, or undefined when there was none or it cannot be read. */
    read: () => decodeSwapState(store.get(OPEN_CHAT_KEY)),
    /** Writes the session's chat when its turns or its step changed; progress and streamed text are not kept. */
    keep(session: Pick<WalkthroughSession, "current" | "keptForSwap">) {
      const { turns, cursor, chatId } = session.current;
      const isSame = turns === seen.turns && cursor === seen.cursor && chatId === seen.chatId;
      seen = session.current;

      if (!isSame) {
        void store.update(OPEN_CHAT_KEY, session.keptForSwap() ?? null);
      }
    }
  };
}

/** The open chat's memory: what `createOpenChat` returns. */
export type OpenChat = ReturnType<typeof createOpenChat>;
