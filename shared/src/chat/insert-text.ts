import type { TextSelection } from "./reply-drafts.ts";

/** A text box's contents and selection, in UTF-16 offsets as both a DOM text area and a Swing one count them. */
type TextBoxState = TextSelection & { readonly value: string };

const WHITESPACE = /\s/u;

function isWordNext(character: string | undefined) {
  return character !== undefined && !WHITESPACE.test(character);
}

/**
 * `text` put in place of the selection (at the caret when nothing is selected), with a space on a side where it would
 * otherwise run into a word; returns the new contents and the caret just after what was put in.
 */
export function insertAtSelection({ selection, text }: { selection: TextBoxState; text: string }) {
  const { value } = selection;
  const start = Math.max(0, Math.min(selection.selectionStart, value.length));
  const end = Math.max(start, Math.min(selection.selectionEnd, value.length));
  const before = value.slice(0, start);
  const after = value.slice(end);
  const inserted = `${isWordNext(before.at(-1)) ? " " : ""}${text}${isWordNext(after[0]) ? " " : ""}`;
  return {
    value: `${before}${inserted}${after}`,
    caret: before.length + inserted.length
  } satisfies {
    value: string;
    caret: number;
  };
}
