// The replies typed under steps and not sent, one per step. Each IDE only says where they are stored.
import { z } from "zod";

import { type DraftKey, draftKeySchema } from "@/shared/src/protocol/schema/draft-key.ts";

/** The most steps whose drafts are kept; the one left untouched longest goes first. */
export const MAX_REPLY_DRAFTS = 50;

export const textSelectionSchema = z.object({
  selectionStart: z.int().nonnegative(),
  selectionEnd: z.int().nonnegative()
});
export type TextSelection = Readonly<z.infer<typeof textSelectionSchema>>;

const replyDraftSchema = draftKeySchema.extend({
  text: z.string(),
  selection: textSelectionSchema.optional()
});
type ReplyDraft = Readonly<z.infer<typeof replyDraftSchema>>;

/** Oldest first. */
export const replyDraftsSchema = z.array(replyDraftSchema).readonly().catch([]);
export type ReplyDrafts = z.infer<typeof replyDraftsSchema>;

/** One string per draft key, to tell when a reused box moves on to another draft. */
export function draftIdOf({ step, code }: DraftKey) {
  return `${step}#${code ?? ""}`;
}

export function createReplyDrafts({ load, save }: { load: () => ReplyDrafts; save: (drafts: ReplyDrafts) => void }) {
  function find({ step, code }: DraftKey) {
    return load().find(draft => draft.step === step && draft.code === code);
  }

  /** Replaces the key's draft, and whatever was typed for the step before its code was known. */
  function put({ key, draft }: { key: DraftKey; draft: ReplyDraft | undefined }) {
    const others = load().filter(other => other.step !== key.step || (other.code !== key.code && other.code !== null));
    save(draft === undefined ? others : [...others, draft].slice(-MAX_REPLY_DRAFTS));
  }

  /** The draft of a step about this code; what was typed before the code was known moves to it. */
  function open(key: DraftKey) {
    const early =
      key.code === null
        ? undefined
        : find({
            step: key.step,
            code: null
          });
    if (early === undefined) {
      return find(key);
    }

    const adopted = {
      ...early,
      code: key.code
    };
    put({
      key,
      draft: adopted
    });
    return adopted;
  }

  return {
    text: (key: DraftKey) => open(key)?.text ?? "",
    selection: (key: DraftKey) => open(key)?.selection,
    /** Empty text drops the draft. */
    write({ key, text }: { key: DraftKey; text: string }) {
      const selection = open(key)?.selection;
      put({
        key,
        draft:
          text === ""
            ? undefined
            : {
                ...key,
                text,
                selection
              }
      });
    },
    /** The caret is kept only with a draft: an empty box has nowhere to put it. */
    select({ key, selection }: { key: DraftKey; selection: TextSelection }) {
      const draft = open(key);
      if (draft) {
        put({
          key,
          draft: {
            ...draft,
            selection
          }
        });
      }
    }
  };
}
