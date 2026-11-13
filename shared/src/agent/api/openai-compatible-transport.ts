import type { Effort } from "@/shared/src/agent-contract.ts";
import type { ChatReply, ChatTransport } from "@/shared/src/agent-contract.ts";
import type { ModelId } from "@/shared/src/model.ts";

import type { ApiConfig, ApiProvider } from "./api-types.ts";
import { resolveUrl, scrubKey } from "./api-types.ts";
import type { HttpOutcome } from "./http.ts";
import { HTTP_STATUS, HTTP_TIMEOUTS_MS, send } from "./http.ts";
import type { ModelDiscovery } from "./model-discovery.ts";
import { sharedModelDiscovery } from "./model-discovery.ts";
import { openAiChatBody, openAiChatBodyViolation, openAiFailure, parseOpenAiChat } from "./openai-wire.ts";

export type ChatBodyBuilder = (request: {
  model: ModelId;
  prompt: string;
  provider: ApiProvider;
  effort: Effort | undefined;
}) => unknown;

type ModelChoice =
  | {
      readonly kind: "chosen";
      readonly model: ModelId;
    }
  | {
      readonly kind: "none";
      readonly reason: string;
    };

export interface OpenAiTransportOptions {
  readonly discovery?: ModelDiscovery;
  readonly buildBody?: ChatBodyBuilder;
}

/** Chats through `POST {baseUrl}/chat/completions`: OpenAI, Ollama, LM Studio and other compatible servers. */
export class OpenAiCompatibleTransport implements ChatTransport {
  private readonly discovery: ModelDiscovery;
  private readonly buildBody: ChatBodyBuilder;

  constructor(
    private readonly config: ApiConfig,
    options: OpenAiTransportOptions = {}
  ) {
    this.discovery = options.discovery ?? sharedModelDiscovery;
    this.buildBody = options.buildBody ?? openAiChatBody;
  }

  async ask({ prompt, signal }: { prompt: string; signal: AbortSignal }) {
    const choice = await this.chooseModel();
    if (choice.kind === "none") {
      return {
        type: "failed",
        message: choice.reason
      } satisfies ChatReply;
    }

    const body = this.buildBody({
      model: choice.model,
      prompt,
      provider: this.config.provider,
      effort: this.config.effort
    });
    const violation = openAiChatBodyViolation(body);
    if (violation !== undefined) {
      return {
        type: "failed",
        message: `Internal error, bad request body: ${violation}`
      } satisfies ChatReply;
    }

    const { key } = this.config;
    const outcome = await send({
      url: resolveUrl({
        base: this.config.baseUrl,
        path: "chat/completions"
      }),
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(key === undefined ? {} : { authorization: `Bearer ${key}` })
      },
      body: JSON.stringify(body),
      timeoutMs: HTTP_TIMEOUTS_MS.chatReply,
      signal
    });
    return this.reply({
      outcome,
      model: choice.model
    });
  }

  private reply({ outcome, model }: { outcome: HttpOutcome; model: ModelId }) {
    const name = this.config.provider.displayName;
    switch (outcome.kind) {
      case "timeout":
        return {
          type: "failed",
          message: `${name} did not answer in time`
        } satisfies ChatReply;
      case "cancelled":
        return {
          type: "failed",
          message: "The request was cancelled"
        } satisfies ChatReply;
      case "unreachable":
        return {
          type: "failed",
          message: this.unreachable()
        } satisfies ChatReply;
      case "response":
        break;
    }

    if (outcome.status !== HTTP_STATUS.ok) {
      return {
        type: "failed",
        message: openAiFailure({
          provider: this.config.provider,
          status: outcome.status,
          body: outcome.body,
          model,
          key: this.config.key
        })
      } satisfies ChatReply;
    }

    const parsed = parseOpenAiChat(outcome.body);
    return (
      parsed.kind === "parsed"
        ? {
            type: "answered",
            text: parsed.value,
            conversation: undefined
          }
        : {
            type: "failed",
            message: `${name} sent an unexpected reply`
          }
    ) satisfies ChatReply;
  }

  private unreachable() {
    const { provider, baseUrl, key } = this.config;
    if (!provider.isLocal) {
      return scrubKey({
        text: `Could not connect to ${baseUrl}`,
        key
      });
    }

    const product = provider.displayName.split(" (")[0] ?? provider.displayName;
    return `Could not connect to ${provider.displayName} at ${baseUrl}. Start ${product} and try again.`;
  }

  private async chooseModel() {
    const { provider, model, baseUrl, key } = this.config;
    const known = model ?? provider.defaultModel;
    if (known !== undefined) {
      return {
        kind: "chosen",
        model: known
      } satisfies ModelChoice;
    }

    const found = await this.discovery.models({
      provider,
      baseUrl,
      key
    });
    const first = found.kind === "found" ? found.models[0] : undefined;
    return (
      first === undefined
        ? {
            kind: "none",
            reason: `Pick a model for ${provider.displayName} in the model picker: it listed none to use.`
          }
        : {
            kind: "chosen",
            model: first
          }
    ) satisfies ModelChoice;
  }
}
