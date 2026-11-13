import type { SessionId } from "@/shared/src/model.ts";

interface Exchange {
  readonly request: string;
  readonly answer: string;
}

export interface ConversationMemoryLimits {
  readonly maxConversations?: number;
  readonly maxHistoryLength?: number;
}

const DEFAULT_MAX_CONVERSATIONS = 20;
const DEFAULT_MAX_HISTORY_LENGTH = 16_000;
const REQUEST_TAIL = 2_000;
const ANSWER_HEAD = 8_000;

/**
 * The earlier turns of conversations held by the host, for a chat service whose messages are self-contained: a
 * follow-up replays them in front of its own prompt. Bounded: the least recently used conversations and the oldest
 * turns go first.
 */
export class ConversationMemory {
  private readonly maxConversations: number;
  private readonly maxHistoryLength: number;
  private readonly conversations = new Map<SessionId, readonly Exchange[]>();

  constructor(limits: ConversationMemoryLimits = {}) {
    this.maxConversations = limits.maxConversations ?? DEFAULT_MAX_CONVERSATIONS;
    this.maxHistoryLength = limits.maxHistoryLength ?? DEFAULT_MAX_HISTORY_LENGTH;
  }

  /** `request` is the whole prompt; its end, where the question sits, is what is kept. */
  remember({ id, request, answer }: { id: SessionId; request: string; answer: string }) {
    const exchange: Exchange = {
      request: request.slice(-REQUEST_TAIL),
      answer: answer.slice(0, ANSWER_HEAD)
    };
    const earlier = this.conversations.get(id) ?? [];
    this.conversations.delete(id);
    this.conversations.set(id, [...earlier, exchange]);
    while (this.conversations.size > this.maxConversations) {
      const eldest = this.conversations.keys().next();
      if (eldest.done === true) {
        return;
      }

      this.conversations.delete(eldest.value);
    }
  }

  /** `prompt` with the conversation's earlier turns in front, newest last; just `prompt` for a new conversation. */
  withHistory({ id, prompt }: { id: SessionId | undefined; prompt: string }) {
    const exchanges = id === undefined ? [] : this.touch(id);
    const turns = exchanges.map(
      exchange => `### You were asked\n${exchange.request}\n\n### You answered\n${exchange.answer}`
    );
    let joined = "";
    let history: string | undefined;
    for (const turn of turns.toReversed()) {
      joined = joined === "" ? turn : `${turn}\n\n${joined}`;

      if (joined.length <= this.maxHistoryLength) {
        history = joined;
      }
    }
    return history === undefined ? prompt : `# Earlier in this conversation\n\n${history}\n\n# Now\n\n${prompt}`;
  }

  private touch(id: SessionId) {
    const exchanges = this.conversations.get(id);
    if (exchanges === undefined) {
      return [] satisfies readonly Exchange[];
    }

    this.conversations.delete(id);
    this.conversations.set(id, exchanges);
    return exchanges;
  }
}
