import type { SessionId } from "@/shared/src/model.ts";

interface Exchange {
  readonly request: string;
  readonly answer: string;
}

const MAX_CONVERSATIONS = 20;
const MAX_HISTORY_LENGTH = 16_000;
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
export function createConversationMemory({
  maxConversations = MAX_CONVERSATIONS,
  maxHistoryLength = MAX_HISTORY_LENGTH
}: {
  maxConversations?: number;
  maxHistoryLength?: number;
} = {}) {
  /** The least recently used first. */
  const conversations = new Map<SessionId, readonly Exchange[]>();

  function keep({ id, exchanges }: { id: SessionId; exchanges: readonly Exchange[] }) {
    conversations.delete(id);
    conversations.set(id, exchanges);
  }

  return {
    /** `request` is the whole prompt; its end, where the question sits, is what is kept. */
    remember({ id, request, answer }: { id: SessionId; request: string; answer: string }) {
      const exchange: Exchange = {
        request: request.slice(-REQUEST_TAIL),
        answer: answer.slice(0, ANSWER_HEAD)
      };
      keep({
        id,
        exchanges: [...(conversations.get(id) ?? []), exchange]
      });

      const eldest = conversations.size > maxConversations ? conversations.keys().next().value : undefined;
      if (eldest !== undefined) {
        conversations.delete(eldest);
      }
    },
    /** `prompt` with the conversation's earlier turns in front, newest last; just `prompt` for a new conversation. */
    withHistory({ id, prompt }: { id: SessionId | undefined; prompt: string }) {
      const exchanges = id === undefined ? undefined : conversations.get(id);
      if (id === undefined || exchanges === undefined) {
        return prompt;
      }

      keep({
        id,
        exchanges
      });
      const history = fittingHistory({
        turns: exchanges.map(({ request, answer }) => `### You were asked\n${request}\n\n### You answered\n${answer}`),
        maxLength: maxHistoryLength
      });
      return history === undefined ? prompt : `# Earlier in this conversation\n\n${history}\n\n# Now\n\n${prompt}`;
    }
  };
}

/** One bounded conversation memory. */
export type ConversationMemory = ReturnType<typeof createConversationMemory>;
