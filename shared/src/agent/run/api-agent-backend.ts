import type { AgentBackend, ChatTransport, Effort } from "@/shared/src/agent-contract.ts";
import { AgentEventType } from "@/shared/src/agent-contract.ts";
import type { ApiKey, ApiProvider, ApiProviderId, BaseUrl } from "@/shared/src/agent/api/api-types.ts";
import { requireApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { ApiAccess } from "@/shared/src/agent/api/api-types.ts";
import { createApiTransport } from "@/shared/src/agent/api/transports/api-transports.ts";
import { startAgentRun } from "@/shared/src/agent/run/agent-run.ts";
import type { RunControls } from "@/shared/src/agent/run/agent-run.ts";
import { createTextToolAgent } from "@/shared/src/agent/tools/text-tool-agent.ts";
import type { ToolCall, ToolResult } from "@/shared/src/agent/tools/tool-protocol.ts";
import type { ModelId, SessionId } from "@/shared/src/model.ts";
import { sessionId } from "@/shared/src/walkthrough/index.ts";

import { type ConversationMemory, createConversationMemory } from "./conversation-memory.ts";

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

/** One turn of a model that only gets text, run by the text tool agent over the project's read-only tools. */
export async function runTextToolTurn({
  controls: { request, deliver, signal },
  serviceName,
  transport,
  tools,
  memory,
  session
}: {
  controls: RunControls;
  serviceName: string;
  transport: ChatTransport;
  tools: ProjectTools;
  memory: ConversationMemory;
  session: SessionId | undefined;
}) {
  const agent = createTextToolAgent({
    serviceName,
    transport,
    tools: call => tools.run(call)
  });
  await agent.run({
    task: memory.withHistory({
      id: request.resumeSessionId,
      prompt: request.prompt
    }),
    session,
    emit(events) {
      for (const item of events) {
        deliver(item);
      }
    },
    signal
  });
}

/** A backend for `agent` whose runs are remembered in `memory` and carried out by `execute`. */
export function createTextToolBackend<Agent extends AgentBackend["agent"]>({
  agent,
  memory,
  execute
}: {
  agent: Agent;
  memory: ConversationMemory;
  execute: (controls: RunControls) => Promise<void>;
}) {
  return {
    agent,
    start: ({ request, onEvent }) =>
      startAgentRun({
        request,
        onEvent,
        memory,
        execute
      })
  } satisfies AgentBackend;
}

/** The failure to report before asking `provider`, when its settings are incomplete. */
function missingSetting({
  provider,
  baseUrl,
  key
}: {
  provider: ApiProvider;
  baseUrl: BaseUrl | undefined;
  key: ApiKey | undefined;
}) {
  if (baseUrl === undefined) {
    return `Set ${provider.displayName}'s address in Settings`;
  }

  const isKeyMissing = key === undefined && provider.access === ApiAccess.KEY_REQUIRED;
  if (isKeyMissing) {
    const hint = provider.keyVariable === undefined ? "" : ` (or set ${provider.keyVariable})`;
    return `Add ${provider.displayName}'s key in Settings${hint}`;
  }

  return undefined;
}

/**
 * An API (Anthropic, OpenAI, or a local OpenAI-compatible server) as an agent. The model cannot read the project, so
 * the text tool agent runs the read-only tools for it, over the provider's transport.
 */
export function createApiAgentBackend({
  agent,
  config,
  projectTools,
  memory = createConversationMemory(),
  newSessionId = freshSessionId
}: ApiAgentDependencies & { readonly agent: ApiProviderId }) {
  const provider = requireApiProvider(agent);
  return createTextToolBackend({
    agent,
    memory,
    async execute(controls: RunControls) {
      const { request, deliver } = controls;
      const baseUrl = config.baseUrl(provider);
      // The key is only looked up once the address is known, as the store may prompt for it
      const key = baseUrl === undefined ? undefined : await config.key(provider);
      const missing = missingSetting({
        provider,
        baseUrl,
        key
      });
      if (missing !== undefined || baseUrl === undefined) {
        deliver({
          type: AgentEventType.FAILED,
          message: missing ?? ""
        });
        return;
      }

      await runTextToolTurn({
        controls,
        serviceName: provider.displayName,
        transport: createApiTransport({
          provider,
          baseUrl,
          key,
          model: request.model ?? config.model(agent),
          effort: request.effort ?? config.effort(agent)
        }),
        tools: projectTools(request.projectRoot),
        memory,
        session: request.resumeSessionId ?? newSessionId()
      });
    }
  });
}
