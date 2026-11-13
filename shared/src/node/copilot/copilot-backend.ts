import type { AgentBackend, AgentEvent, AgentRequest, AgentRun } from "@/shared/src/agent-contract.ts";
import type { ProjectTools } from "@/shared/src/agent/api-agent-backend.ts";
import { ConversationMemory } from "@/shared/src/agent/conversation-memory.ts";
import { TextToolAgent } from "@/shared/src/agent/text-tool-agent.ts";

import { AllowanceGate, CachedTokenSource } from "./access.ts";
import type { AccessTokenSource } from "./access.ts";
import type { HubChat } from "./copilot-transport.ts";
import { MICROSOFT_COPILOT_NAME, MicrosoftCopilotTransport } from "./copilot-transport.ts";
import { COPILOT_CLIENT_ID, COPILOT_SCOPE } from "./hub-protocol.ts";
import { chatOnHub } from "./hub-socket.ts";
import { MsalRuntimeTokenSource } from "./msal-token-source.ts";

const TOKEN_LIFETIME_MS = 20 * 60_000;

/** What outlives a run: the token, the spent-allowance pause and the conversations follow-ups replay. */
export interface MicrosoftCopilotState {
  readonly tokens: CachedTokenSource;
  readonly allowance: AllowanceGate;
  readonly memory: ConversationMemory;
}

export function newMicrosoftCopilotState(
  source: AccessTokenSource = new MsalRuntimeTokenSource({
    clientId: COPILOT_CLIENT_ID,
    scope: COPILOT_SCOPE
  })
) {
  return {
    tokens: new CachedTokenSource(source, TOKEN_LIFETIME_MS),
    allowance: new AllowanceGate(),
    memory: new ConversationMemory()
  } satisfies MicrosoftCopilotState;
}

export interface MicrosoftCopilotDependencies {
  readonly projectTools: (projectRoot: string) => ProjectTools;
  readonly state?: MicrosoftCopilotState;
  readonly chat?: HubChat;
}

/**
 * Microsoft Copilot (copilot.com, the consumer chat; not GitHub Copilot) as an agent: it cannot read the project, so
 * `TextToolAgent` runs the read-only tools for it, and each message goes to the copilot.com chat hub as the personal
 * Microsoft account Windows is signed in to. The anonymous guest chat no longer answers text, so there is no
 * signed-out route.
 */
export class MicrosoftCopilotBackend implements AgentBackend {
  readonly agent = "microsoft-copilot";
  private readonly state: MicrosoftCopilotState;

  constructor(private readonly dependencies: MicrosoftCopilotDependencies) {
    this.state = dependencies.state ?? newMicrosoftCopilotState();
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
        this.state.memory.remember({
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
    const { tokens, allowance, memory } = this.state;
    const tools = this.dependencies.projectTools(request.projectRoot);
    const agent = new TextToolAgent({
      serviceName: MICROSOFT_COPILOT_NAME,
      transport: new MicrosoftCopilotTransport({
        chat: this.dependencies.chat ?? chatOnHub,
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
}
