import { decodeChat, encodeChat, sessionId, titleOf, upsertRecent } from "@ide-code-walkthrough/shared";
import type { ChatId, RecentChat, SessionId } from "@ide-code-walkthrough/shared";

import { brand } from "@/shared/src/brand.ts";
import type { SessionSnapshot } from "@/vscode/src/session/snapshot.ts";
import { agentById } from "@/vscode/src/settings/settings-model.ts";

/** The subset of `vscode.Memento` the recents use (workspaceState). */
export interface KeyValueStore {
  get(key: string): unknown;
  update(key: string, value: unknown): PromiseLike<void>;
}

interface StoredChat {
  readonly id: string;
  readonly title: string;
  readonly updatedAt: number;
  readonly agent: string;
  readonly sessionId: string;
  readonly turns: string;
}

const STORE_KEY = "codeWalkthrough.recents";

function isStoredChat(value: unknown): value is StoredChat {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const record = value as Readonly<Record<string, unknown>>;
  return (
    typeof record["id"] === "string" &&
    typeof record["title"] === "string" &&
    typeof record["updatedAt"] === "number" &&
    typeof record["agent"] === "string" &&
    typeof record["sessionId"] === "string" &&
    typeof record["turns"] === "string"
  );
}

/** The workspace's finished chats, newest first, kept in workspace state so they survive a restart. */
export class RecentChats {
  readonly #store: KeyValueStore;
  readonly #now: () => number;

  constructor(store: KeyValueStore, now: () => number = Date.now) {
    this.#store = store;
    this.#now = now;
  }

  #items() {
    const stored = this.#store.get(STORE_KEY);
    return (Array.isArray(stored) ? stored.filter(isStoredChat) : []) satisfies readonly StoredChat[];
  }

  summaries() {
    return this.#items().map(item => ({
      id: brand<ChatId>(item.id),
      title: item.title,
      updatedAt: item.updatedAt,
      agent: agentById(item.agent)
    }));
  }

  find(id: ChatId) {
    const item = this.#items().find(candidate => candidate.id === id);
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
    } satisfies RecentChat | undefined;
  }

  /** Keeps the snapshot's chat, replacing its earlier version; a chat nobody answered is not worth keeping. */
  async record({ snapshot, session }: { snapshot: SessionSnapshot; session: SessionId | undefined }) {
    const id = snapshot.chatId;
    const hasAnswer = snapshot.turns.some(turn => turn.role === "agent");
    if (id === undefined || !hasAnswer) {
      return;
    }

    const entry: StoredChat = {
      id,
      title: titleOf(snapshot.turns),
      updatedAt: this.#now(),
      agent: snapshot.agent ?? "",
      sessionId: session ?? "",
      turns: encodeChat(snapshot.turns)
    };
    await this.#store.update(
      STORE_KEY,
      upsertRecent({
        list: this.#items(),
        chat: entry,
        idOf: item => brand<ChatId>(item.id)
      })
    );
  }

  async remove(id: ChatId) {
    await this.#store.update(
      STORE_KEY,
      this.#items().filter(item => item.id !== id)
    );
  }

  async clear() {
    await this.#store.update(STORE_KEY, []);
  }
}
