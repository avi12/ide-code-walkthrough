import type { AgentBackend, AgentEvent, AgentRequest, AgentRun, Effort } from "@/shared/src/agent-contract.ts";
import type { ModelId, SessionId } from "@/shared/src/model.ts";
import { sessionId } from "@/shared/src/walkthrough/index.ts";

import { createApiTransport } from "./api/api-transports.ts";
import type { ApiKey, ApiProvider, ApiProviderId, BaseUrl } from "./api/api-types.ts";
import { requireApiProvider } from "./api/api-types.ts";
import { ConversationMemory } from "./conversation-memory.ts";
import { TextToolAgent } from "./text-tool-agent.ts";
import type { ToolCall, ToolResult } from "./tool-protocol.ts";

function freshSessionId() {
  const id = sessionId(crypto.randomUUID());
  if (id === undefined) {
    throw new Error("Could not create a session id");
  }

  return id;
}

/** The read-only project access the host gives the model; the host enforces its own limits and scope. */
export interface ProjectTools {
  run(call: ToolCall): Promise<ToolResult>;
}

/** The user's settings for the API agents; the host reads keys from its secret store. */
export interface ApiConfigSource {
  baseUrl(provider: ApiProvider): BaseUrl | undefined;
  key(provider: ApiProvider): Promise<ApiKey | undefined>;
  model(agent: ApiProviderId): ModelId | undefined;
  effort(agent: ApiProviderId): Effort | undefined;
}

export interface ApiAgentDependencies {
  readonly config: ApiConfigSource;
  readonly projectTools: (projectRoot: string) => ProjectTools;
  /** What outlives a run: the earlier turns of each conversation, replayed by follow-ups. */
  readonly memory?: ConversationMemory;
  readonly newSessionId?: () => SessionId;
}

/**
 * An API (Anthropic, OpenAI, or a local OpenAI-compatible server) as an agent. The model cannot read the project, so
 * `TextToolAgent` runs the read-only tools for it, over the provider's transport.
 */
export class ApiAgentBackend implements AgentBackend {
  private readonly provider: ApiProvider;
  private readonly memory: ConversationMemory;

  constructor(
    readonly agent: ApiProviderId,
    private readonly dependencies: ApiAgentDependencies
  ) {
    this.provider = requireApiProvider(agent);
    this.memory = dependencies.memory ?? new ConversationMemory();
  }

  start({ request, onEvent }: { request: AgentRequest; onEvent: (event: AgentEvent) => void }) {
    const controller = new AbortController();
    let isEnded = false;
    const deliver = (event: AgentEvent) => {
      if (isEnded) {
        return;
      }

      isEnded = event.type === "finished" || event.type === "failed";

      if (event.type === "finished" && event.sessionId !== undefined) {
        this.memory.remember({
          id: event.sessionId,
          request: request.prompt,
          answer: event.text
        });
      }

      onEvent(event);
    };
    void this.execute({
      request,
      deliver,
      signal: controller.signal
    }).catch((error: unknown) => {
      deliver({
        type: "failed",
        message: error instanceof Error ? error.message : "The agent failed"
      });
    });
    return { cancel: () => controller.abort() } satisfies AgentRun;
  }

  private async execute({
    request,
    deliver,
    signal
  }: {
    request: AgentRequest;
    deliver: (event: AgentEvent) => void;
    signal: AbortSignal;
  }) {
    const { config } = this.dependencies;
    const { provider } = this;
    const baseUrl = config.baseUrl(provider);
    if (baseUrl === undefined) {
      deliver({
        type: "failed",
        message: `Set ${provider.displayName}'s address in Settings`
      });
      return;
    }

    const key = await config.key(provider);
    if (key === undefined && provider.access === "key-required") {
      const hint = provider.keyVariable === undefined ? "" : ` (or set ${provider.keyVariable})`;
      deliver({
        type: "failed",
        message: `Add ${provider.displayName}'s key in Settings${hint}`
      });
      return;
    }

    const transport = createApiTransport({
      provider,
      baseUrl,
      key,
      model: request.model ?? config.model(this.agent),
      effort: request.effort ?? config.effort(this.agent)
    });
    const tools = this.dependencies.projectTools(request.projectRoot);
    const agent = new TextToolAgent({
      serviceName: provider.displayName,
      transport,
      tools: call => tools.run(call)
    });
    const session = request.resumeSessionId ?? (this.dependencies.newSessionId ?? freshSessionId)();
    const task = this.memory.withHistory({
      id: request.resumeSessionId,
      prompt: request.prompt
    });
    await agent.run({
      task,
      session,
      emit(events) {
        for (const item of events) {
          deliver(item);
        }
      },
      signal
    });
  }
}
