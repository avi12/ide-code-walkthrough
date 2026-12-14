// Code Walkthrough chats in a view of its own, and leaves VS Code's Chat view where VS Code keeps it. An earlier
// version moved that view into the Code Walkthrough container; this undoes the move once, and tidies the container.

import { z } from "zod";

import { EXTENSION_NAMESPACE, VsCodeCommand } from "@/vscode/utils/ids.ts";

/** The Chat view of VS Code 1.149 (`ChatViewId` in `contrib/chat/browser/chat.ts`). */
export const CHAT_VIEW_ID = "workbench.panel.chat.view.copilot";
/** Where VS Code puts the Chat view itself (`ChatViewContainerId`). */
export const NATIVE_CONTAINER_ID = "workbench.panel.chat";
/** The tree views this container had in earlier versions, still in a manifest that is not reloaded yet. */
export const LEGACY_VIEW_IDS = [`${EXTENSION_NAMESPACE}.history`, `${EXTENSION_NAMESPACE}.chats`] as const;
/** VS Code's command that moves views, taking `{ viewIds, destinationId }`. */
export const MOVE_VIEWS_COMMAND = VsCodeCommand.MOVE_VIEWS;

/** Where the Chat view was last put, as kept for this profile. */
export const ChatPlace = {
  OURS: "ours",
  NATIVE: "native"
} as const;
export const chatPlaceSchema = z.enum(ChatPlace);
export type ChatPlace = z.infer<typeof chatPlaceSchema>;

/** What placing needs from VS Code. */
export interface PlacementPorts {
  /** The commands this VS Code has. */
  commands(): Thenable<readonly string[]>;
  execute(command: string, ...args: unknown[]): Thenable<unknown>;
  /** The place kept, by the extension, for this profile. */
  remembered(): ChatPlace | undefined;
  remember(place: ChatPlace): Thenable<void>;
}

/** Moves the Chat view back if an earlier version took it. False when it moved nothing. */
export async function restoreChat(ports: PlacementPorts) {
  if (ports.remembered() !== ChatPlace.OURS) {
    return false;
  }

  const commands = await ports.commands();
  if (!commands.includes(MOVE_VIEWS_COMMAND)) {
    return false;
  }

  await ports.execute(MOVE_VIEWS_COMMAND, {
    viewIds: [CHAT_VIEW_ID],
    destinationId: NATIVE_CONTAINER_ID
  });
  await ports.remember(ChatPlace.NATIVE);
  return true;
}

/**
 * Hides the views an earlier manifest gave the container. VS Code makes `<view>.removeView` for every view it
 * lists (`registerViewsVisibilityActionsForContainer` in `browser/parts/views/viewPaneContainer.ts`); it does nothing
 * for a view that is already hidden or no longer listed, so it is safe on every start. False when none was listed.
 */
export async function hideLegacyViews(ports: Pick<PlacementPorts, "commands" | "execute">) {
  const commands = await ports.commands();
  const listed = LEGACY_VIEW_IDS.map(view => `${view}.removeView`).filter(command => commands.includes(command));
  await Promise.all(listed.map(command => ports.execute(command)));
  return listed.length > 0;
}
