import { type ClipPlayer, clipPlayerFileName } from "@ide-code-walkthrough/shared/host/os-audio";
import { readSettings } from "@ide-code-walkthrough/shared/settings";
import * as vscode from "vscode";

import { workspaceConfig } from "@/vscode/utils/host/vscode-adapters.ts";
import { BUNDLED_NATIVE_PATH } from "@/vscode/utils/ids.ts";

/** The player this extension ships, on the device chosen in the settings. */
export function bundledClipPlayer(extensionUri: vscode.Uri) {
  return {
    binary: vscode.Uri.joinPath(extensionUri, ...BUNDLED_NATIVE_PATH, clipPlayerFileName(process.platform)).fsPath,
    device: () => readSettings(workspaceConfig.reader).narration.outputDevice
  } satisfies ClipPlayer;
}
