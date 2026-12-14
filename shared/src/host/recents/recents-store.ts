import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
import { createGuard } from "@/shared/src/guard.ts";
import { decodeChat, encodeChat, sessionId, titleOf, upsertRecent } from "@/shared/src/index.ts";
import type { ChatId, SessionId } from "@/shared/src/index.ts";
import { Role } from "@/shared/src/model.ts";
import type { SessionSnapshot } from "@/shared/src/session/index.ts";
import { agentById } from "@/shared/src/settings/index.ts";

/** The subset of `vscode.Memento` the recents use (workspaceState). */
export interface KeyValueStore {
  get(key: string): unknown;
  update(key: string, value: unknown): PromiseLike<void>;
}

const storedChatSchema = z.object({
  id: z.string(),
  title: z.string(),
  updatedAt: z.number(),
  agent: z.string(),
  sessionId: z.string(),
  turns: z.string()
});

type StoredChat = Readonly<z.infer<typeof storedChatSchema>>;

const STORE_KEY = "codeWalkthrough.recents";

const isStoredChat = createGuard(storedChatSchema);

/** The workspace's finished chats, newest first, kept in workspace state so they survive a restart. */
export function createRecentChats({ store, now = Date.now }: { store: KeyValueStore; now?: () => number }) {
  function items() {
    const stored = store.get(STORE_KEY);
    return (Array.isArray(stored) ? stored.filter(isStoredChat) : []) satisfies readonly StoredChat[];
  }

  return {
    summaries: () =>
      items().map(item => ({
        id: brand<ChatId>(item.id),
        title: item.title,
        updatedAt: item.updatedAt,
        agent: agentById(item.agent)
      })),
    find(id: ChatId) {
      const item = items().find(candidate => candidate.id === id);
      if (item === undefined) {
        return undefined;
      }

      const decoded = decodeChat(item.turns);
      if (!decoded.ok) {
        return undefined;
      }

      return {
        id,
        title: item.title,
        updatedAt: item.updatedAt,
        agent: agentById(item.agent),
        sessionId: item.sessionId === "" ? undefined : sessionId(item.sessionId),
        turns: decoded.value
      };
    },
    /** Keeps the snapshot's chat, replacing its earlier version; a chat nobody answered is not worth keeping. */
    async record({ snapshot, session }: { snapshot: SessionSnapshot; session: SessionId | undefined }) {
      const id = snapshot.chatId;
      const hasAnswer = snapshot.turns.some(turn => turn.role === Role.AGENT);
      if (id === undefined || !hasAnswer) {
        return;
      }

      const entry: StoredChat = {
        id,
        title: titleOf(snapshot.turns),
        updatedAt: now(),
        agent: snapshot.agent ?? "",
        sessionId: session ?? "",
        turns: encodeChat(snapshot.turns)
      };
      await store.update(
        STORE_KEY,
        upsertRecent({
          list: items(),
          chat: entry,
          idOf: item => brand<ChatId>(item.id)
        })
      );
    },
    async remove(id: ChatId) {
      await store.update(
        STORE_KEY,
        items().filter(item => item.id !== id)
      );
    },
    async clear() {
      await store.update(STORE_KEY, []);
    }
  };
}

/** The workspace's recent chats: what `createRecentChats` returns. */
export type RecentChats = ReturnType<typeof createRecentChats>;
