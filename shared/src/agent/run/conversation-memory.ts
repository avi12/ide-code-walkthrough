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

/** The longest run of the newest `turns` that fits in `maxLength`, oldest first; undefined when none fits. */
function fittingHistory({ turns, maxLength }: { turns: readonly string[]; maxLength: number }) {
  let joined = "";
  let history: string | undefined;
  for (const turn of turns.toReversed()) {
    joined = joined === "" ? turn : `${turn}\n\n${joined}`;

    if (joined.length <= maxLength) {
      history = joined;
    }
  }
  return history;
}

/**
 * The earlier turns of conversations held by the host, for a chat service whose messages are self-contained: a
 * follow-up replays them in front of its own prompt. Bounded: the least recently used conversations and the oldest
 * turns go first.
 */
export function createConversationMemory(limits: ConversationMemoryLimits = {}) {
  const maxConversations = limits.maxConversations ?? DEFAULT_MAX_CONVERSATIONS;
  const maxHistoryLength = limits.maxHistoryLength ?? DEFAULT_MAX_HISTORY_LENGTH;
  const conversations = new Map<SessionId, readonly Exchange[]>();

  function touch(id: SessionId) {
    const exchanges = conversations.get(id);
    if (exchanges === undefined) {
      return [] satisfies readonly Exchange[];
    }

    conversations.delete(id);
    conversations.set(id, exchanges);
    return exchanges;
  }

  return {
    /** `request` is the whole prompt; its end, where the question sits, is what is kept. */
    remember({ id, request, answer }: { id: SessionId; request: string; answer: string }) {
      const exchange: Exchange = {
        request: request.slice(-REQUEST_TAIL),
        answer: answer.slice(0, ANSWER_HEAD)
      };
      const earlier = conversations.get(id) ?? [];
      conversations.delete(id);
      conversations.set(id, [...earlier, exchange]);
      while (conversations.size > maxConversations) {
        const eldest = conversations.keys().next();
        if (eldest.done === true) {
          return;
        }

        conversations.delete(eldest.value);
      }
    },
    /** `prompt` with the conversation's earlier turns in front, newest last; just `prompt` for a new conversation. */
    withHistory({ id, prompt }: { id: SessionId | undefined; prompt: string }) {
      const exchanges = id === undefined ? [] : touch(id);
      const history = fittingHistory({
        turns: exchanges.map(
          exchange => `### You were asked\n${exchange.request}\n\n### You answered\n${exchange.answer}`
        ),
        maxLength: maxHistoryLength
      });
      return history === undefined ? prompt : `# Earlier in this conversation\n\n${history}\n\n# Now\n\n${prompt}`;
    }
  };
}

/** One bounded conversation memory. */
export type ConversationMemory = ReturnType<typeof createConversationMemory>;
