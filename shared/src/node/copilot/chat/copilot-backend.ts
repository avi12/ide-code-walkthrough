import type { AgentBackend, AgentEvent, AgentRequest } from "@/shared/src/agent-contract.ts";
import { startAgentRun } from "@/shared/src/agent/run/agent-run.ts";
import type { RunControls } from "@/shared/src/agent/run/agent-run.ts";
import type { ProjectTools } from "@/shared/src/agent/run/api-agent-backend.ts";
import { createConversationMemory } from "@/shared/src/agent/run/conversation-memory.ts";
import type { ConversationMemory } from "@/shared/src/agent/run/conversation-memory.ts";
import { createTextToolAgent } from "@/shared/src/agent/tools/text-tool-agent.ts";
import { createAllowanceGate, createCachedTokenSource } from "@/shared/src/node/copilot/auth/access.ts";
import type { AccessTokenSource, AllowanceGate, CachedTokenSource } from "@/shared/src/node/copilot/auth/access.ts";
import { createMsalRuntimeTokenSource } from "@/shared/src/node/copilot/auth/msal-token-source.ts";
import { COPILOT_CLIENT_ID, COPILOT_SCOPE } from "@/shared/src/node/copilot/hub/hub-protocol.ts";
import { chatOnHub } from "@/shared/src/node/copilot/hub/hub-socket.ts";
import { createPageChat } from "@/shared/src/node/copilot/page/page-chat.ts";
import type { PageChat } from "@/shared/src/node/copilot/page/page-chat.ts";

import type { HubChat } from "./copilot-transport.ts";
import { createCopilotTransport, MICROSOFT_COPILOT_NAME } from "./copilot-transport.ts";

const TOKEN_LIFETIME_MS = 20 * 60_000;

/** What outlives a run: the token, the spent-allowance pause and the conversations follow-ups replay. */
export interface MicrosoftCopilotState {
  readonly tokens: CachedTokenSource;
  readonly allowance: AllowanceGate;
  readonly memory: ConversationMemory;
  readonly page: PageChat;
}

export function newMicrosoftCopilotState({
  addonFile,
  page = createPageChat(),
  source = createMsalRuntimeTokenSource({
    clientId: COPILOT_CLIENT_ID,
    scope: COPILOT_SCOPE,
    addonFile
  })
}: {
  addonFile?: string | undefined;
  source?: AccessTokenSource;
  page?: PageChat;
} = {}) {
  return {
    tokens: createCachedTokenSource({
      source,
      lifetimeMs: TOKEN_LIFETIME_MS
    }),
    allowance: createAllowanceGate(),
    memory: createConversationMemory(),
    page
  } satisfies MicrosoftCopilotState;
}

export interface MicrosoftCopilotDependencies {
  readonly projectTools: (projectRoot: string) => ProjectTools;
  readonly state?: MicrosoftCopilotState;
  readonly chat?: HubChat;
}

/**
 * Microsoft Copilot (copilot.com, the consumer chat; not GitHub Copilot) as an agent: it cannot read the project, so
 * the text tool agent runs the read-only tools for it, and each message goes to copilot.com as a personal Microsoft
 * account: straight to its chat hub where Windows can sign in silently, else on its page in a hidden browser. The
 * anonymous guest chat no longer answers text, so there is no signed-out route.
 */
export function createMicrosoftCopilotBackend(dependencies: MicrosoftCopilotDependencies) {
  const state = dependencies.state ?? newMicrosoftCopilotState();

  async function execute({ request, deliver, signal }: RunControls) {
    const { tokens, allowance, memory, page } = state;
    const tools = dependencies.projectTools(request.projectRoot);
    const agent = createTextToolAgent({
      serviceName: MICROSOFT_COPILOT_NAME,
      transport: createCopilotTransport({
        chat: dependencies.chat ?? chatOnHub,
        page,
        tokens,
        allowance
      }),
      tools: call => tools.run(call)
    });
    const task = memory.withHistory({
      id: request.resumeSessionId,
      prompt: request.prompt
    });
    await agent.run({
      task,
      session: request.resumeSessionId,
      emit(events) {
        for (const item of events) {
          deliver(item);
        }
      },
      signal
    });
  }

  return {
    agent: "microsoft-copilot",
    start: ({ request, onEvent }: { request: AgentRequest; onEvent: (event: AgentEvent) => void }) =>
      startAgentRun({
        request,
        onEvent,
        memory: state.memory,
        execute
      })
  } satisfies AgentBackend;
}
