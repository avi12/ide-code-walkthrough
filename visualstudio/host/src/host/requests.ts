import { API_PROVIDERS, apiProviderById, voiceLabel, voiceName } from "@ide-code-walkthrough/shared";
import type { CoreHost } from "@ide-code-walkthrough/shared/host";

import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { INCOMING_REQUESTS, textParam } from "@/visualstudio/host/src/rpc/protocol.ts";
import type { IncomingRequest } from "@/visualstudio/host/src/rpc/protocol.ts";

class InvalidParams extends Error {
  constructor(method: string) {
    super(`Invalid params for ${method}`);
  }
}
/** The providers whose key can be set, as VS Code's picker lists them. */
function settableProviders() {
  const settable = API_PROVIDERS.filter(
    provider => provider.access === "key-required" || provider.id === "openai-compatible"
  );
  return settable.map(({ id, displayName }) => ({
    id,
    displayName
  }));
}
function blankToUndefined(text: string | undefined) {
  return text === undefined || text.trim() === "" ? undefined : text;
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
      return settableProviders();
    case INCOMING_REQUESTS.API_KEY_SET: {
      const provider = apiProviderById(
        textParam({
          params,
          name: "provider"
        }) ?? ""
      );
      const key = blankToUndefined(
        textParam({
          params,
          name: "key"
        })
      );
      if (provider === undefined || key === undefined) {
        throw new InvalidParams(method);
      }

      await host.apiKeys.set({
        provider,
        key
      });
      await host.refreshAgents();
      return null;
    }
    case INCOMING_REQUESTS.API_KEY_CLEAR: {
      const provider = apiProviderById(
        textParam({
          params,
          name: "provider"
        }) ?? ""
      );
      if (provider === undefined) {
        throw new InvalidParams(method);
      }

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
      const voice = voiceName(
        textParam({
          params,
          name: "voice"
        })
      );
      if (voice === undefined) {
        throw new InvalidParams(method);
      }

      await host.chooseVoice(voice);
      return null;
    }
    case INCOMING_REQUESTS.REPLY_TO_STEP: {
      const text = blankToUndefined(
        textParam({
          params,
          name: "text"
        })
      );
      if (text === undefined) {
        throw new InvalidParams(method);
      }

      await host.session.reply(text);
      return null;
    }
  }
}
