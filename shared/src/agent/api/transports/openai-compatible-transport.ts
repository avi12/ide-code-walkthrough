import type { Effort } from "@/shared/src/agent-contract.ts";
import type { ChatReply, ChatTransport } from "@/shared/src/agent-contract.ts";
import { ChatReplyType } from "@/shared/src/agent-contract.ts";
import type { ApiConfig, ApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { ApiProtocol, resolveUrl, scrubKey } from "@/shared/src/agent/api/api-types.ts";
import type { ModelDiscovery } from "@/shared/src/agent/api/discovery/model-discovery.ts";
import { sharedModelDiscovery } from "@/shared/src/agent/api/discovery/model-discovery.ts";
import { DiscoveryResultKind } from "@/shared/src/agent/api/discovery/model-discovery.ts";
import { authHeaders } from "@/shared/src/agent/api/transports/auth-headers.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type { ModelId } from "@/shared/src/model.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";

import type { HttpOutcome } from "./http.ts";
import { HTTP_STATUS, HTTP_TIMEOUTS_MS, send } from "./http.ts";
import { HttpMethod, HttpOutcomeKind } from "./http.ts";
import { openAiChatBody, openAiChatBodyViolation, openAiFailure, parseOpenAiChat } from "./openai-wire.ts";
import { WireResultKind } from "./openai-wire.ts";
import { noReply } from "./transport-failure.ts";

export type ChatBodyBuilder = (request: {
  model: ModelId;
  prompt: string;
  provider: ApiProvider;
  effort: Effort | undefined;
}) => unknown;

const ModelChoiceKind = {
  CHOSEN: "chosen",
  NONE: "none"
} as const;

type ModelChoice =
  | {
      readonly kind: typeof ModelChoiceKind.CHOSEN;
      readonly model: ModelId;
    }
  | {
      readonly kind: typeof ModelChoiceKind.NONE;
      readonly reason: string;
    };

export interface OpenAiTransportOptions {
  readonly config: ApiConfig;
  readonly discovery?: ModelDiscovery;
  readonly buildBody?: ChatBodyBuilder;
}

type Parts = Required<OpenAiTransportOptions>;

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

function outcomeReply({ config, outcome, model }: { config: ApiConfig; outcome: HttpOutcome; model: ModelId }) {
  const name = config.provider.displayName;
  switch (outcome.kind) {
    case HttpOutcomeKind.CANCELLED:
      return {
        type: ChatReplyType.FAILED,
        message: "The request was cancelled"
      } satisfies ChatReply;
    case HttpOutcomeKind.TIMEOUT:
    case HttpOutcomeKind.UNREACHABLE:
    case HttpOutcomeKind.DROPPED:
      return noReply({
        kind: outcome.kind,
        service: name,
        unreachable: unreachableMessage(config),
        isLocal: config.provider.isLocal
      });
    case HttpOutcomeKind.RESPONSE:
      break;
  }

  if (outcome.status !== HTTP_STATUS.OK) {
    return {
      type: ChatReplyType.FAILED,
      message: openAiFailure({
        provider: config.provider,
        status: outcome.status,
        body: outcome.body,
        model,
        key: config.key
      })
    } satisfies ChatReply;
  }

  const parsed = parseOpenAiChat(outcome.body);
  return (
    parsed.kind === WireResultKind.PARSED
      ? {
          type: ChatReplyType.ANSWERED,
          text: parsed.value,
          conversation: undefined
        }
      : {
          type: ChatReplyType.FAILED,
          message: `${name} sent an unexpected reply`
        }
  ) satisfies ChatReply;
}

async function chooseModel({ config, discovery }: Pick<Parts, "config" | "discovery">) {
  const { provider, model, baseUrl, key } = config;
  const known = model ?? provider.defaultModel;
  if (known !== undefined) {
    return {
      kind: ModelChoiceKind.CHOSEN,
      model: known
    } satisfies ModelChoice;
  }

  const found = await discovery.models({
    provider,
    baseUrl,
    key
  });
  const first = found.kind === DiscoveryResultKind.FOUND ? found.models[0] : undefined;
  return (
    first === undefined
      ? {
          kind: ModelChoiceKind.NONE,
          reason: `Pick a model for ${provider.displayName} in the model picker: it listed none to use.`
        }
      : {
          kind: ModelChoiceKind.CHOSEN,
          model: first
        }
  ) satisfies ModelChoice;
}

async function askOpenAi({
  config,
  discovery,
  buildBody,
  prompt,
  signal
}: Parts & {
  prompt: string;
  signal: AbortSignal;
}) {
  const choice = await chooseModel({
    config,
    discovery
  });
  if (choice.kind === ModelChoiceKind.NONE) {
    return {
      type: ChatReplyType.FAILED,
      message: choice.reason
    } satisfies ChatReply;
  }

  const body = buildBody({
    model: choice.model,
    prompt,
    provider: config.provider,
    effort: config.effort
  });
  const violation = openAiChatBodyViolation(body);
  if (violation !== undefined) {
    return {
      type: ChatReplyType.FAILED,
      message: `Internal error, bad request body: ${violation}`
    } satisfies ChatReply;
  }

  const { key } = config;
  const outcome = await send({
    url: resolveUrl({
      base: config.baseUrl,
      path: "chat/completions"
    }),
    method: HttpMethod.POST,
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      ...authHeaders({
        protocol: ApiProtocol.OPENAI_CHAT_COMPLETIONS,
        key
      })
    },
    body: JSON.stringify(body),
    timeoutMs: HTTP_TIMEOUTS_MS.chatReply,
    signal,
    // A local server that is not running will not be running in a second either
    ...(config.provider.isLocal ? {} : { retry: RETRY_POLICIES.request })
  });
  return outcomeReply({
    config,
    outcome,
    model: choice.model
  });
}

/** Chats through `POST {baseUrl}/chat/completions`: OpenAI, Ollama, LM Studio and other compatible servers. */
export function createOpenAiTransport({
  config,
  discovery = sharedModelDiscovery,
  buildBody = openAiChatBody
}: OpenAiTransportOptions) {
  return {
    ask: ({ prompt, signal }) =>
      askOpenAi({
        config,
        discovery,
        buildBody,
        prompt,
        signal
      })
  } satisfies ChatTransport;
}
