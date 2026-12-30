import type {
  AgentBackend,
  AgentEvent,
  AgentId,
  AgentRequest,
  AgentRun,
  ChatTransport,
  Effort
} from "@/shared/src/agent-contract.ts";
import { AgentEventType } from "@/shared/src/agent-contract.ts";
import type { ApiConfig, ApiKey, ApiProvider, ApiProviderId, BaseUrl } from "@/shared/src/agent/api/api-types.ts";
import { ApiProtocol, requireApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { createAnthropicTransport } from "@/shared/src/agent/api/transports/anthropic-transport.ts";
import { createOpenAiTransport } from "@/shared/src/agent/api/transports/openai-compatible-transport.ts";
import { runTextToolAgent } from "@/shared/src/agent/tools/text-tool-agent.ts";
import type { ToolCall, ToolResult } from "@/shared/src/agent/tools/tool-protocol.ts";
import type { ModelId, SessionId } from "@/shared/src/model.ts";
import { sessionId } from "@/shared/src/walkthrough/index.ts";

import { type ConversationMemory, createConversationMemory } from "./conversation-memory.ts";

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

/** What one question is asked with. */
interface PreparedTurn {
  readonly serviceName: string;
  readonly transport: ChatTransport;
  readonly session: SessionId | undefined;
}

/**
 * A model that only gets text as an agent: the text tool agent runs the project's read-only tools for it. A run ends
 * once, and an error `prepare` throws fails it.
 */
export function createTextToolBackend({
  agent,
  memory,
  projectTools,
  prepare
}: {
  agent: AgentId;
  /** What outlives a run: the earlier turns of each conversation, replayed by follow-ups. */
  memory: ConversationMemory;
  projectTools: (projectRoot: string) => ProjectTools;
  prepare: (request: AgentRequest) => Promise<PreparedTurn>;
}) {
  return {
    agent,
    start({ request, onEvent }) {
      const controller = new AbortController();
      let isEnded = false;
      function deliver(event: AgentEvent) {
        if (isEnded) {
          return;
        }

        isEnded = event.type === AgentEventType.FINISHED || event.type === AgentEventType.FAILED;

        const isRememberable = event.type === AgentEventType.FINISHED && event.sessionId !== undefined;
        if (isRememberable) {
          memory.remember({
            id: event.sessionId,
            request: request.prompt,
            answer: event.text
          });
        }

        onEvent(event);
      }

      async function run() {
        const { serviceName, transport, session } = await prepare(request);
        const tools = projectTools(request.projectRoot);
        await runTextToolAgent({
          serviceName,
          transport,
          tools: call => tools.run(call),
          task: memory.withHistory({
            id: request.resumeSessionId,
            prompt: request.prompt
          }),
          session,
          emit(events) {
            for (const event of events) {
              deliver(event);
            }
          },
          signal: controller.signal
        });
      }

      void run().catch((error: unknown) => {
        deliver({
          type: AgentEventType.FAILED,
          message: error instanceof Error ? error.message : "The agent failed"
        });
      });
      return { cancel: () => controller.abort() } satisfies AgentRun;
    }
  } satisfies AgentBackend;
}

/** An API (Anthropic, OpenAI, or a local OpenAI-compatible server) as an agent. */
export function createApiAgentBackend({
  agent,
  config,
  projectTools,
  memory = createConversationMemory()
}: {
  agent: ApiProviderId;
  config: ApiConfigSource;
  projectTools: (projectRoot: string) => ProjectTools;
  memory?: ConversationMemory;
}) {
  const provider = requireApiProvider(agent);
  return createTextToolBackend({
    agent,
    memory,
    projectTools,
    async prepare(request) {
      const baseUrl = config.baseUrl(provider);
      if (baseUrl === undefined) {
        throw new Error(`Set ${provider.displayName}'s address in Settings`);
      }

      // The key is only looked up once the address is known, as the store may prompt for it
      const key = await config.key(provider);
      const isKeyMissing = key === undefined && provider.isKeyRequired;
      if (isKeyMissing) {
        throw new Error(`Add ${provider.displayName}'s key in Settings (or set ${provider.keyVariable})`);
      }

      const target: ApiConfig = {
        provider,
        baseUrl,
        key,
        model: request.model ?? config.model(agent),
        effort: request.effort ?? config.effort(agent)
      };
      return {
        serviceName: provider.displayName,
        transport:
          provider.protocol === ApiProtocol.ANTHROPIC_MESSAGES
            ? createAnthropicTransport(target)
            : createOpenAiTransport({ config: target }),
        session: request.resumeSessionId ?? sessionId(crypto.randomUUID())
      };
    }
  });
}
