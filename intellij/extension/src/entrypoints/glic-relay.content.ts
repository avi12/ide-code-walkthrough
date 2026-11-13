import { defineContentScript } from "#imports";
import { BridgeMessage, bridgeMessenger } from "@/lib/bridge-channel.ts";
import { type Activation, GLIC_URL, GlicCommand, GlicReport } from "@/lib/bridge-vocab.ts";
import { ExtensionMessage, extensionMessenger } from "@/lib/extension-channel.ts";
import { sleep } from "@/lib/sleep.ts";

/*
 * Beside the bridge, in the extension's world: only this world reaches the worker, and the two
 * share the document, so they talk through DOM events. It asks the worker whether this tab was
 * opened for a session before it lets the bridge take the page over.
 */

const HELLO_TRIES = 5;
const HELLO_GAP_MS = 400;

async function askWorkerWhoOwnsTab() {
  for (let attempt = 0; attempt < HELLO_TRIES; attempt++) {
    const hello = await extensionMessenger.sendMessage(ExtensionMessage.GLIC_HELLO).catch(() => null);
    if (hello?.isMine) {
      return {
        title: hello.title,
        url: hello.url
      };
    }

    await sleep(HELLO_GAP_MS);
  }
  return null;
}

function toWorker(sending: Promise<void>) {
  void sending.catch(() => {});
}

export default defineContentScript({
  matches: [`${GLIC_URL}*`],
  runAt: "document_start",
  async main() {
    let activation: Activation | null = null;

    bridgeMessenger.onMessage(BridgeMessage.PRESENT, () => activation);
    bridgeMessenger.onMessage(BridgeMessage.CAPTURE, () =>
      extensionMessenger.sendMessage(ExtensionMessage.GLIC_CAPTURE).catch(() => null)
    );
    bridgeMessenger.onMessage(BridgeMessage.SESSION, () =>
      extensionMessenger.sendMessage(ExtensionMessage.GLIC_SESSION).catch(() => null)
    );
    bridgeMessenger.onMessage(BridgeMessage.CLIP, ({ data }) =>
      extensionMessenger.sendMessage(ExtensionMessage.GLIC_CLIP, data).catch(() => null)
    );

    bridgeMessenger.onMessage(GlicReport.BOOTED, () => toWorker(extensionMessenger.sendMessage(GlicReport.BOOTED)));
    bridgeMessenger.onMessage(GlicReport.READY, () => toWorker(extensionMessenger.sendMessage(GlicReport.READY)));
    bridgeMessenger.onMessage(GlicReport.STATE, ({ data }) =>
      toWorker(extensionMessenger.sendMessage(GlicReport.STATE, data))
    );
    bridgeMessenger.onMessage(GlicReport.FAILED, ({ data }) =>
      toWorker(extensionMessenger.sendMessage(GlicReport.FAILED, data))
    );
    bridgeMessenger.onMessage(GlicReport.CAPTION, ({ data }) =>
      toWorker(extensionMessenger.sendMessage(GlicReport.CAPTION, data))
    );

    extensionMessenger.onMessage(GlicCommand.START_LIVE, () => bridgeMessenger.sendMessage(GlicCommand.START_LIVE));
    extensionMessenger.onMessage(GlicCommand.BEGIN_TEXT, () => bridgeMessenger.sendMessage(GlicCommand.BEGIN_TEXT));
    extensionMessenger.onMessage(GlicCommand.SUBMIT, () => bridgeMessenger.sendMessage(GlicCommand.SUBMIT));

    const owned = await askWorkerWhoOwnsTab();
    if (owned) {
      activation = owned;
      void bridgeMessenger.sendMessage(BridgeMessage.ACTIVATE, owned).catch(() => {});
    }
  }
});
