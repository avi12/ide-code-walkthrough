import { browser } from "wxt/browser";

import { defineContentScript } from "#imports";
import { ExtensionMessage, extensionMessenger } from "@/lib/extension-channel.ts";
import { INSTALLED_ATTRIBUTE, PAIR_CODE_PARAMETER, parsePairUrl, PLUGIN_HOST, PluginPath } from "@/lib/plugin-api.ts";

/*
 * On the pairing page the plugin opens in the default browser: tells the page the extension is
 * here (it hides its install steps), takes the one-time code out of the address bar, and hands
 * it to the worker, which trades it for the session's token and opens the Gemini window.
 */

const STATUS_ID = "extension-status";
const RESULT_ATTRIBUTE = "data-pair-result";

function showStatus(text: string) {
  const status = document.getElementById(STATUS_ID);
  if (status) {
    status.textContent = text;
  }
}

function whenReady(action: () => void) {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", action, { once: true });
    return;
  }

  action();
}

export default defineContentScript({
  matches: [`http://${PLUGIN_HOST}${PluginPath.PAIR_PAGE}*`],
  runAt: "document_start",
  async main() {
    const root = document.documentElement;
    root.setAttribute(INSTALLED_ATTRIBUTE, browser.runtime.getManifest().version);
    const pairing = parsePairUrl(location.href);
    if (!pairing) {
      return;
    }

    const address = new URL(location.href);
    address.searchParams.delete(PAIR_CODE_PARAMETER);
    history.replaceState(null, "", address.pathname);
    const result = await extensionMessenger.sendMessage(ExtensionMessage.PAIR, pairing).catch(() => null);
    whenReady(() => {
      root.setAttribute(RESULT_ATTRIBUTE, result?.isStarted ? "started" : "refused");
      showStatus(
        result?.isStarted
          ? "Gemini is opening in its own window. This tab closes by itself."
          : (result?.detail ?? "The extension did not answer")
      );
    });
  }
});
