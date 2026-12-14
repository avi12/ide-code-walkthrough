import { definePageMessaging, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
import type { WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { getWebviewApi } from "vscode-svelte/page";
import { env } from "vscode-svelte/window";

/** Defined by VS Code in a webview; only its presence is read here, as `getWebviewApi` shares the one it gives. */
declare const acquireVsCodeApi: unknown;

const SENT_EVENT = "walkthrough:sent";

/** Outside VS Code (the stub harness, a plain browser) a message becomes an event on the window instead. */
const eventPoster = {
  postMessage: (message: WebviewMessage) => window.dispatchEvent(new CustomEvent(SENT_EVENT, { detail: message }))
};

/** Whether VS Code shows the page, so its native controls can be asked for; other hosts show this page too. */
export const HAS_VS_CODE = typeof acquireVsCodeApi === "function";
const poster = HAS_VS_CODE ? getWebviewApi() : eventPoster;

/** Posts a message already built, as the step session and the clip host shared with other hosts do. */
export function send(message: WebviewMessage) {
  poster.postMessage(message);
}

export const { sendMessage, onMessage } = definePageMessaging({
  post: send,
  listen(listener) {
    function receive({ data }: MessageEvent<unknown>) {
      listener(data);
    }

    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }
});

/** One cleanup for several subscriptions, as `onMount` and `$effect` take it. */
export function stopEach(stops: readonly (() => void)[]) {
  return () => {
    for (const stop of stops) {
      stop();
    }
  };
}

/** Asks the host to draw a diagram and open it in the IDE's own editor, not in this page. */
export function openDiagram(source: string) {
  sendMessage(WalkthroughMessage.OPEN_DIAGRAM, {
    source
  });
}

/**
 * Opens a web link: VS Code answers `env.openExternal` itself and refuses every other kind, while the other hosts of
 * this page take it as a message.
 */
export async function openLink(url: string) {
  if (!HAS_VS_CODE) {
    sendMessage(WalkthroughMessage.OPEN_LINK, {
      url
    });
    return;
  }

  try {
    await env.openExternal(url);
  } catch (error) {
    console.warn("The link was not opened", error);
  }
}
