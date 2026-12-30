import { RECENTS_COPY } from "@ide-code-walkthrough/shared/chat";
import type { CoreHost } from "@ide-code-walkthrough/shared/host";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import { agoText } from "@ide-code-walkthrough/shared/page/text.ts";
import { pickValue } from "vscode-svelte/native";

/** The earlier chats in a searchable list: pick one to open it, or delete it with its button. */
export async function showRecentChats(host: Pick<CoreHost, "recentChats" | "openRecent" | "deleteRecent">) {
  function rows() {
    const now = Date.now();
    return host.recentChats().map(chat => ({
      value: chat.id,
      label: chat.title,
      description: agoText({
        time: chat.updatedAt,
        now
      }),
      buttons: [
        {
          iconId: "trash",
          tooltip: translate(RECENTS_COPY.DELETE)
        }
      ]
    }));
  }

  const id = await pickValue({
    title: translate(RECENTS_COPY.TITLE),
    placeholder: translate("recents_pick"),
    items: rows(),
    async onButton({ item }, { setItems }) {
      await host.deleteRecent(item.value);
      setItems(rows());
    }
  });
  if (id !== undefined) {
    host.openRecent(id);
  }
}
