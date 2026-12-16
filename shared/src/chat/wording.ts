// The keys of the chat's and the step card's copy, one home for every host that shows them: the wording itself is
// the catalog in `shared/src/i18n/_locales`, read through `translate(key)`.
import type { MessageKey } from "@/shared/src/i18n/index.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { PadeStatus } from "@/shared/src/protocol/index.ts";

export const EMPTY_CHAT_TEXT = "empty_chat" satisfies MessageKey;

export interface PadeNote {
  readonly label: MessageKey;
  readonly detail: MessageKey;
}

export const PADE_NOTES: Readonly<Record<PadeStatus, PadeNote>> = {
  connected: {
    label: "pade_connected_label",
    detail: "pade_connected_detail"
  },
  found: {
    label: "pade_found_label",
    detail: "pade_found_detail"
  }
};

export const TOOLTIPS = {
  RECENTS: "tooltip_recents",
  TOGGLE_EDITOR: "tooltip_toggle_editor",
  NEW_CHAT: "tooltip_new_chat",
  MODEL: "tooltip_model",
  EFFORT: "tooltip_effort",
  STALE_STEP: "tooltip_stale_step",
  BACK_SENTENCE: "tooltip_back_sentence",
  FORWARD_SENTENCE: "tooltip_forward_sentence",
  PREVIOUS_STEP: "tooltip_previous_step",
  NEXT_STEP: "tooltip_next_step",
  PLAY: "tooltip_play",
  PAUSE: "tooltip_pause",
  FROM_START: "tooltip_from_start"
} as const satisfies Record<string, MessageKey>;

/** What a screen reader says for a control whose tooltip is a whole sentence, or that has no text of its own. */
export const ACCESSIBLE_NAMES = {
  RECENTS: "a11y_recents",
  TOGGLE_EDITOR: "a11y_toggle_editor",
  NEW_CHAT: "a11y_new_chat",
  STALE_STEP: "a11y_stale_step",
  BACK_SENTENCE: "a11y_back_sentence",
  FORWARD_SENTENCE: "a11y_forward_sentence",
  QUESTION: "a11y_question",
  MESSAGES: "a11y_messages",
  CURRENT_STEP: "a11y_current_step",
  SELECTED: "a11y_selected",
  AUDIO: "a11y_audio",
  DIAGRAM: "a11y_diagram",
  PREVIEW: "a11y_preview"
} as const satisfies Record<string, MessageKey>;

export const PICKER_COPY = {
  MODEL: "picker_model",
  EFFORT: "picker_effort",
  CURRENT: "picker_current",
  DEFAULT_MODEL: "picker_default_model",
  OTHER_AGENTS: "picker_other_agents"
} as const satisfies Record<string, MessageKey>;

export const RECENTS_COPY = {
  TITLE: "recents_title",
  EMPTY: "recents_empty",
  DELETE: "recents_delete",
  DELETE_ALL: "recents_delete_all"
} as const satisfies Record<string, MessageKey>;

/** What the step's text box does with what is typed: the values are the messages it sends. */
export const REPLY_MODE = {
  ASK: "stepReply",
  CHANGE: "requestChange"
} as const;

export type ReplyMode = (typeof REPLY_MODE)[keyof typeof REPLY_MODE];

export const REPLY_COPY = {
  [REPLY_MODE.ASK]: {
    tab: "reply_ask_tab",
    placeholder: "reply_ask_placeholder",
    submit: "reply_ask_submit"
  },
  [REPLY_MODE.CHANGE]: {
    tab: "reply_change_tab",
    placeholder: "reply_change_placeholder",
    submit: "reply_change_submit"
  }
} as const satisfies Record<ReplyMode, Record<string, MessageKey>>;

/** A change to a step can be asked only of a PADE session that takes it. */
export function canRequestChange(padeStatus: PadeStatus | null | undefined) {
  return padeStatus === PadeStatus.CONNECTED;
}

export const LISTEN_LABELS = {
  PLAY: "answer_play",
  PAUSE: "tooltip_pause"
} as const satisfies Record<string, MessageKey>;

export const CHANGE_NOTE = "change_note" satisfies MessageKey;
export const AUTO_REGENERATE_LABEL = "auto_regenerate_label" satisfies MessageKey;
export const PROMPT_PLACEHOLDER = "prompt_placeholder" satisfies MessageKey;

export function stepPosition({ index, count, title }: { index: number; count: number; title: string | null }) {
  return title
    ? translate("step_position_titled", [index + 1, count, title])
    : translate("step_position", [index + 1, count]);
}
