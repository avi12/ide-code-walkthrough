// What every page of this extension may ask of its host, and how what it sends reaches the walkthrough.
import { isRecord } from "@ide-code-walkthrough/shared";
import { parseWebviewMessage } from "@ide-code-walkthrough/shared/protocol";

import type { Send } from "@/vscode/utils/native/pickers.ts";

/** The part of `showPage` and `showPageInset` that is the same for the chat and the step card. */
export function pageWiring(send: Send) {
  return {
    allow: {
      methods: ["env.openExternal" as const]
    },
    isMessage: isRecord,
    onMessage(data: object) {
      const message = parseWebviewMessage(data);
      if (message !== undefined) {
        send(message);
      }
    }
  };
}
