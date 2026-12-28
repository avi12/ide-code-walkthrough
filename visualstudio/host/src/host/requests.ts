import { apiProviderById, KEY_PROVIDERS, voiceLabel, voiceName } from "@ide-code-walkthrough/shared";
import type { CoreHost } from "@ide-code-walkthrough/shared/host";

import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { INCOMING_REQUESTS, textParam } from "@/visualstudio/host/src/rpc/protocol.ts";
import type { IncomingRequest } from "@/visualstudio/host/src/rpc/protocol.ts";

/** `value`, or a failure of the request when the params did not hold it. */
function required<Value>({ value, method }: { value: Value | undefined; method: IncomingRequest }) {
  if (value === undefined) {
    throw new Error(`Invalid params for ${method}`);
  }

  return value;
}

function filledText({ params, name }: { params: JsonObject; name: string }) {
  const text = textParam({
    params,
    name
  });
  return text === undefined || text.trim() === "" ? undefined : text;
}

function providerOf({ params, method }: { params: JsonObject; method: IncomingRequest }) {
  const id = textParam({
    params,
    name: "provider"
  });
  return required({
    value: apiProviderById(id ?? ""),
    method
  });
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
  switch (method) {
    case INCOMING_REQUESTS.API_PROVIDERS:
      return KEY_PROVIDERS.map(({ id, displayName }) => ({
        id,
        displayName
      }));
    case INCOMING_REQUESTS.API_KEY_SET: {
      const provider = providerOf({
        params,
        method
      });
      const key = required({
        value: filledText({
          params,
          name: "key"
        }),
        method
      });
      await host.apiKeys.set({
        provider,
        key
      });
      await host.refreshAgents();
      return null;
    }
    case INCOMING_REQUESTS.API_KEY_CLEAR: {
      const provider = providerOf({
        params,
        method
      });
      await host.apiKeys.clear(provider);
      await host.refreshAgents();
      return null;
    }
    case INCOMING_REQUESTS.VOICES: {
      const { voices } = await host.narrationVoices();
      return {
        current: host.settings().narration.voice,
        voices: voices.map(voice => ({
          name: voice.shortName,
          displayName: voiceLabel(voice),
          locale: voice.locale,
          gender: voice.gender
        }))
      };
    }
    case INCOMING_REQUESTS.VOICE_CHOOSE: {
      const name = textParam({
        params,
        name: "voice"
      });
      const voice = required({
        value: voiceName(name),
        method
      });
      await host.chooseVoice(voice);
      return null;
    }
    case INCOMING_REQUESTS.REPLY_TO_STEP: {
      const text = required({
        value: filledText({
          params,
          name: "text"
        }),
        method
      });
      await host.session.reply(text);
      return null;
    }
  }
}
