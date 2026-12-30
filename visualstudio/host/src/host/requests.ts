import { apiProviderById, KEY_PROVIDERS, voiceName } from "@ide-code-walkthrough/shared";
import type { CoreHost } from "@ide-code-walkthrough/shared/host";

import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { voicePicker } from "@/visualstudio/host/src/host/voice-picker.ts";
import { INCOMING_REQUESTS, textParam } from "@/visualstudio/host/src/rpc/protocol.ts";
import type { IncomingRequest } from "@/visualstudio/host/src/rpc/protocol.ts";

function filledText(text: string) {
  return text.trim() === "" ? undefined : text;
}

/** Every extension-to-host request of `visualstudio/PROTOCOL.md`, applied to the `CoreHost` of the open solution. */
export async function answerRequest({
  host,
  method,
  params
}: {
  host: CoreHost;
  method: IncomingRequest;
  params: JsonObject;
}) {
  /** What `parse` reads in the param `name`; the request fails when that is nothing. */
  function required<Value>({ name, parse }: { name: string; parse: (text: string) => Value | undefined }) {
    const text = textParam({
      params,
      name
    });
    const value = parse(text ?? "");
    if (value === undefined) {
      throw new Error(`Invalid params for ${method}`);
    }

    return value;
  }

  function provider() {
    return required({
      name: "provider",
      parse: apiProviderById
    });
  }

  switch (method) {
    case INCOMING_REQUESTS.API_PROVIDERS:
      return KEY_PROVIDERS.map(({ id, displayName }) => ({
        id,
        displayName
      }));
    case INCOMING_REQUESTS.API_KEY_SET:
      await host.apiKeys.set({
        provider: provider(),
        key: required({
          name: "key",
          parse: filledText
        })
      });
      await host.refreshAgents();
      return null;
    case INCOMING_REQUESTS.API_KEY_CLEAR:
      await host.apiKeys.clear(provider());
      await host.refreshAgents();
      return null;
    case INCOMING_REQUESTS.VOICES:
      return voicePicker({
        listing: await host.narrationVoices(),
        current: host.settings().narration.voice
      });
    case INCOMING_REQUESTS.VOICE_CHOOSE:
      await host.chooseVoice(
        required({
          name: "voice",
          parse: voiceName
        })
      );
      return null;
    case INCOMING_REQUESTS.REPLY_TO_STEP:
      await host.session.reply(
        required({
          name: "text",
          parse: filledText
        })
      );
      return null;
  }
}
