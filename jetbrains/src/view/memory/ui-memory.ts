import { REPLY_MODE, replyDraftsSchema, textSelectionSchema } from "@ide-code-walkthrough/shared/chat";
// What the user left in the views, kept in the project's storage so it outlives a swap and a restart
import type { KeyValueStore } from "@ide-code-walkthrough/shared/host/recents";
import { stepKeySchema } from "@ide-code-walkthrough/shared/protocol";
import { z } from "zod";

const UI_MEMORY_KEY = "codeWalkthrough.ui";
/** How long typing pauses before it is written: every write rewrites the whole of the project's storage. */
const UI_WRITE_DELAY_MS = 300;

/** The plugin's own text boxes, by name. */
export const TEXT_BOX = {
  PROMPT: "prompt",
  REPLY: "reply"
} as const;

export type TextBox = (typeof TEXT_BOX)[keyof typeof TEXT_BOX];

const scrollTopSchema = z.int().nonnegative();

const uiSchema = z.object({
  /** The question typed in the chat and not sent. */
  prompt: z.string().catch(""),
  /** The replies typed under steps and not sent. */
  replyDrafts: replyDraftsSchema,
  /** The one reply saved before each step had its own; the first step shown takes it. */
  reply: z.string().catch(""),
  replyMode: z.enum(REPLY_MODE).catch(REPLY_MODE.ASK),
  /** Whether the step's lit lines and card are switched on. */
  isEditorShown: z.boolean().catch(true),
  /** The caret or selection in each text box; a reply's is kept with its draft. */
  selections: z.partialRecord(z.enum(TEXT_BOX), textSelectionSchema).optional().catch(undefined),
  /** The text box that has the keyboard, when one of the plugin's does. */
  focusedBox: z.enum(TEXT_BOX).optional().catch(undefined),
  /** How far down the chat's messages are scrolled. */
  chatScrollTop: scrollTopSchema.optional().catch(undefined),
  /** How far down the card's body is scrolled, and for which step. */
  stepScroll: z
    .object({
      key: stepKeySchema,
      top: scrollTopSchema
    })
    .optional()
    .catch(undefined)
});

type UiState = z.infer<typeof uiSchema>;

/** What the views left, read from `store` and written back once typing pauses. */
export function createUiMemory(store: KeyValueStore) {
  // Anything unreadable starts the views empty, field by field
  let state = uiSchema.parse(z.looseObject({}).catch({}).parse(store.get(UI_MEMORY_KEY)));
  let pending: ReturnType<typeof setTimeout> | undefined;

  function flush() {
    if (pending === undefined) {
      return;
    }

    clearTimeout(pending);
    pending = undefined;
    void store.update(UI_MEMORY_KEY, state);
  }

  return {
    read: () => state,
    keep(changes: Partial<UiState>) {
      const next = {
        ...state,
        ...changes
      };
      const isSame = uiSchema.keyof().options.every(key => next[key] === state[key]);
      if (isSame) {
        return;
      }

      state = next;
      clearTimeout(pending);
      pending = setTimeout(flush, UI_WRITE_DELAY_MS);
    },
    /** Writes what is still waiting, for a view or a plugin about to go away. */
    flush
  };
}

export type UiMemory = ReturnType<typeof createUiMemory>;
