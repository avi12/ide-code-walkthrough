// The ids the code shares with the manifest and with VS Code, each spelled here alone.
import type { ReplyMode } from "@ide-code-walkthrough/shared/chat";

/** What every id this extension contributes starts with. */
export const EXTENSION_NAMESPACE = "codeWalkthrough";
const THREAD_NAMESPACE = `${EXTENSION_NAMESPACE}.thread` as const;

/** The commands the extension registers. */
export const Command = {
  ADD_AGENT: `${EXTENSION_NAMESPACE}.addAgent`,
  MIC: `${EXTENSION_NAMESPACE}.mic`,
  PICK_MODEL: `${EXTENSION_NAMESPACE}.pickModel`,
  PICK_EFFORT: `${EXTENSION_NAMESPACE}.pickEffort`,
  ASK: `${EXTENSION_NAMESPACE}.ask`,
  REPLY_TO_STEP: `${EXTENSION_NAMESPACE}.replyToStep`,
  NEXT: `${EXTENSION_NAMESPACE}.next`,
  PREVIOUS: `${EXTENSION_NAMESPACE}.previous`,
  CANCEL: `${EXTENSION_NAMESPACE}.cancel`,
  RESET: `${EXTENSION_NAMESPACE}.reset`,
  SHOW_STEP: `${EXTENSION_NAMESPACE}.showStep`,
  TOGGLE_EDITOR: `${EXTENSION_NAMESPACE}.toggleEditor`,
  TOGGLE_AUTO_REGENERATE: `${EXTENSION_NAMESPACE}.toggleAutoRegenerate`,
  CHOOSE_VOICE: `${EXTENSION_NAMESPACE}.chooseVoice`,
  CHOOSE_OUTPUT: `${EXTENSION_NAMESPACE}.chooseOutput`,
  REFRESH_AGENTS: `${EXTENSION_NAMESPACE}.refreshAgents`,
  SET_API_KEY: `${EXTENSION_NAMESPACE}.setApiKey`,
  CLEAR_API_KEY: `${EXTENSION_NAMESPACE}.clearApiKey`,
  RECENT_CHATS: `${EXTENSION_NAMESPACE}.recentChats`,
  CLEAR_RECENTS: `${EXTENSION_NAMESPACE}.clearRecents`,
  OPEN_SETTINGS: `${EXTENSION_NAMESPACE}.openSettings`,
  TOGGLE_PLAYBACK: `${EXTENSION_NAMESPACE}.togglePlayback`
} as const;
export type Command = (typeof Command)[keyof typeof Command];

/** The buttons of the step's comment thread. */
export const ThreadCommand = {
  PLAY: `${THREAD_NAMESPACE}.play`,
  PAUSE: `${THREAD_NAMESPACE}.pause`,
  FROM_START: `${THREAD_NAMESPACE}.fromStart`,
  BACK_SENTENCE: `${THREAD_NAMESPACE}.backSentence`,
  FORWARD_SENTENCE: `${THREAD_NAMESPACE}.forwardSentence`,
  MODEL: `${THREAD_NAMESPACE}.model`,
  EFFORT: `${THREAD_NAMESPACE}.effort`,
  DIAGRAM: `${THREAD_NAMESPACE}.diagram`,
  RELOAD: `${THREAD_NAMESPACE}.reload`
} as const;

/** The command of a reply button of the thread, one for each way of replying. */
export function threadReplyCommand(mode: ReplyMode) {
  return `${THREAD_NAMESPACE}.${mode}`;
}

/** The context keys the manifest's `when` clauses read. */
export const ContextKey = {
  BUSY: `${EXTENSION_NAMESPACE}.busy`,
  HAS_WALKTHROUGH: `${EXTENSION_NAMESPACE}.hasWalkthrough`,
  CAN_NEXT: `${EXTENSION_NAMESPACE}.canNext`,
  CAN_PREVIOUS: `${EXTENSION_NAMESPACE}.canPrevious`,
  EDITOR_SHOWN: `${EXTENSION_NAMESPACE}.editorShown`
} as const;
export type ContextKey = (typeof ContextKey)[keyof typeof ContextKey];

/** The chat's view, and the pages in `entrypoints` that it and the step's card show. */
export const CHAT_VIEW_ID = `${EXTENSION_NAMESPACE}.chatView`;
export const CHAT_PAGE = "chat";
export const STEP_PAGE = "step";

/** The comment controller and status bar item of the step. */
export const STEP_THREAD_ID = `${EXTENSION_NAMESPACE}.step`;
export const PLAYBACK_STATUS_ID = `${EXTENSION_NAMESPACE}.playback`;

/** VS Code's own commands that the extension runs. */
export const VsCodeCommand = {
  SET_CONTEXT: "setContext",
  OPEN_WITH: "vscode.openWith",
  MOVE_VIEWS: "vscode.moveViews",
  EXECUTE_DEFINITION_PROVIDER: "vscode.executeDefinitionProvider",
  OPEN_SETTINGS: "workbench.action.openSettings",
  MANAGE_CHAT_MODELS: "workbench.action.chat.manage"
} as const;

/** The scheme of a URI that names a file on disk. */
export const FILE_SCHEME = "file";

/** Where the native binaries ship, inside the extension's folder. */
export const BUNDLED_NATIVE_PATH = ["assets", "native"] as const;
