import type { ChatReply, ChatTransport } from "@/shared/src/agent-contract.ts";
import { ChatReplyType } from "@/shared/src/agent-contract.ts";
import type { ApiConfig } from "@/shared/src/agent/api/api-types.ts";
import { scrubKey } from "@/shared/src/agent/api/api-types.ts";
import type { ModelDiscovery } from "@/shared/src/agent/api/discovery/model-discovery.ts";
import { sharedModelDiscovery } from "@/shared/src/agent/api/discovery/model-discovery.ts";
import { DiscoveryResultKind } from "@/shared/src/agent/api/discovery/model-discovery.ts";
import { translate } from "@/shared/src/i18n/index.ts";

import { failedReply, postChat } from "./chat-request.ts";
import { HttpStatus } from "./http.ts";
import { openAiChatBody, openAiChatBodyViolation, openAiFailure, parseOpenAiChat } from "./openai-wire.ts";

function unreachableMessage({ provider, baseUrl, key }: ApiConfig) {
  if (!provider.isLocal) {
    return scrubKey({
      text: translate("error_unreachable", baseUrl),
      key
    });
  }

  const product = provider.displayName.split(" (")[0] ?? provider.displayName;
  return translate("error_local_unreachable", [provider.displayName, baseUrl, product]);
}

/** The model asked for, else the provider's default, else the first its server lists. */
async function chooseModel({ config, discovery }: { config: ApiConfig; discovery: ModelDiscovery }) {
  const known = config.model ?? config.provider.defaultModel;
  if (known !== undefined) {
    return known;
  }

  const found = await discovery.models(config);
  return found.kind === DiscoveryResultKind.FOUND ? found.models[0] : undefined;
}

async function askOpenAi({
  config,
  discovery,
  prompt,
  signal
}: {
  config: ApiConfig;
  discovery: ModelDiscovery;
  prompt: string;
  signal: AbortSignal;
}) {
  const { provider, key } = config;
  const name = provider.displayName;
  const model = await chooseModel({
    config,
    discovery
  });
  if (model === undefined) {
    return failedReply(`Pick a model for ${name} in the model picker: it listed none to use.`);
  }

  const body = openAiChatBody({
    model,
    prompt,
    provider,
    effort: config.effort
  });
  const violation = openAiChatBodyViolation(body);
  if (violation !== undefined) {
    return failedReply(`Internal error, bad request body: ${violation}`);
  }

  return postChat({
    config,
    path: "chat/completions",
    body,
    signal,
    service: name,
    unreachable: unreachableMessage(config),
    read({ status, body: reply }) {
      if (status !== HttpStatus.OK) {
        return failedReply(
          openAiFailure({
            provider,
            status,
            body: reply,
            model,
            key
          })
        );
      }

      const parsed = parseOpenAiChat(reply);
      return (
        parsed.ok
          ? {
              type: ChatReplyType.ANSWERED,
              text: parsed.value,
              conversation: undefined
            }
          : failedReply(`${name} sent an unexpected reply`)
      ) satisfies ChatReply;
    }
  });
}

/** Chats through `POST {baseUrl}/chat/completions`: OpenAI, Ollama, LM Studio and other compatible servers. */
export function createOpenAiTransport({
  config,
  discovery = sharedModelDiscovery
}: {
  config: ApiConfig;
  discovery?: ModelDiscovery;
}) {
  return {
    ask: ({ prompt, signal }) =>
      askOpenAi({
        config,
        discovery,
        prompt,
        signal
      })
  } satisfies ChatTransport;
}
