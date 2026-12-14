import { RECENTS_COPY } from "@ide-code-walkthrough/shared/chat";
import type { CoreHost } from "@ide-code-walkthrough/shared/host";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import { agoText } from "@ide-code-walkthrough/shared/page/text.ts";
import * as vscode from "vscode";

function deleteButton() {
  return {
    iconPath: new vscode.ThemeIcon("trash"),
    tooltip: translate(RECENTS_COPY.DELETE)
  } satisfies vscode.QuickInputButton;
}

/** The earlier chats in a searchable list: pick one to open it, or delete it with its button. */
export function showRecentChats(host: Pick<CoreHost, "recentChats" | "openRecent" | "deleteRecent">) {
  const picker = vscode.window.createQuickPick();
  picker.title = translate(RECENTS_COPY.TITLE);
  picker.placeholder = translate("recents_pick");

  function list() {
    const now = Date.now();
    picker.items = host.recentChats().map(chat => ({
      label: chat.title,
      description: agoText({
        time: chat.updatedAt,
        now
      }),
      buttons: [deleteButton()]
    }));
  }

  function chosen(item: vscode.QuickPickItem) {
    return host.recentChats()[picker.items.indexOf(item)]?.id;
  }

  picker.onDidAccept(() => {
    const [item] = picker.selectedItems;
    const id = item === undefined ? undefined : chosen(item);
    picker.hide();

    if (id !== undefined) {
      host.openRecent(id);
    }
  });
  picker.onDidTriggerItemButton(async ({ item }) => {
    const id = chosen(item);
    if (id !== undefined) {
      await host.deleteRecent(id);
      list();
    }
  });
  picker.onDidHide(() => {
    picker.dispose();
  });
  list();
  picker.show();
}
