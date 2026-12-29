import { EXTENSION_NAMESPACE } from "@/vscode/utils/ids.ts";

// The ids the manifest and the code share for the chat view.
export const CHAT_VIEW_ID = `${EXTENSION_NAMESPACE}.chatView`;
/** The page in `entrypoints` the view shows. */
export const CHAT_PAGE = "chat";
/** The step card's page, shown between the editor's lines. */
export const STEP_PAGE = "step";
