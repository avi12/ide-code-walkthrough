import { type MessagePoster, postMessage, type WebviewMessage } from "@ide-code-walkthrough/shared/protocol";

interface VsCodeApi {
  postMessage(message: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

export const SENT_EVENT = "walkthrough:sent";

/** Outside VS Code (the stub harness, a plain browser) a message becomes an event on the window instead. */
const eventPoster: VsCodeApi = {
  postMessage: message => window.dispatchEvent(new CustomEvent(SENT_EVENT, { detail: message }))
};

const HAS_VS_CODE = typeof acquireVsCodeApi === "function";
const poster: MessagePoster<WebviewMessage> = HAS_VS_CODE ? acquireVsCodeApi() : eventPoster;

export function send(message: WebviewMessage) {
  return postMessage({
    poster,
    message
  });
}
