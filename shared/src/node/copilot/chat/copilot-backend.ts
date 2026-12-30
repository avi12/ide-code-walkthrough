import { createTextToolBackend, runTextToolTurn } from "@/shared/src/agent/run/api-agent-backend.ts";
import type { ProjectTools } from "@/shared/src/agent/run/api-agent-backend.ts";
import { createConversationMemory } from "@/shared/src/agent/run/conversation-memory.ts";
import type { ConversationMemory } from "@/shared/src/agent/run/conversation-memory.ts";
import { createAllowanceGate, createCachedTokenSource } from "@/shared/src/node/copilot/auth/access.ts";
import type { AccessTokenSource, AllowanceGate, CachedTokenSource } from "@/shared/src/node/copilot/auth/access.ts";
import { MICROSOFT_COPILOT_NAME } from "@/shared/src/node/copilot/hub/hub-protocol.ts";
import { chatOnHub } from "@/shared/src/node/copilot/hub/hub-socket.ts";

import type { HubChat } from "./copilot-transport.ts";
import { createCopilotTransport } from "./copilot-transport.ts";

const TOKEN_LIFETIME_MS = 20 * 60_000;

/** What outlives a run: the token, the spent-allowance pause and the conversations follow-ups replay. */
export interface MicrosoftCopilotState {
  readonly tokens: CachedTokenSource;
  readonly allowance: AllowanceGate;
  readonly memory: ConversationMemory;
}

export function newMicrosoftCopilotState(source: AccessTokenSource) {
  return {
    tokens: createCachedTokenSource({
      source,
      lifetimeMs: TOKEN_LIFETIME_MS
    }),
    allowance: createAllowanceGate(),
    memory: createConversationMemory()
  } satisfies MicrosoftCopilotState;
}

export interface MicrosoftCopilotDependencies {
  readonly projectTools: (projectRoot: string) => ProjectTools;
  readonly state: MicrosoftCopilotState;
  /** Told when a message could not be sent because nobody is signed in. */
  readonly onSignedOut: () => void;
  readonly chat?: HubChat;
}

/**
 * Microsoft Copilot (copilot.com, the consumer chat; not GitHub Copilot) as an agent: it cannot read the project, so
 * the text tool agent runs the read-only tools for it, and each message goes to its chat hub as a personal Microsoft
 * account. Its site answers nobody else: without an account it asks to be shown that no robot is writing.
 */
export function createMicrosoftCopilotBackend({
  projectTools,
  state,
  onSignedOut,
  chat = chatOnHub
}: MicrosoftCopilotDependencies) {
  return createTextToolBackend({
    agent: "microsoft-copilot",
    memory: state.memory,
    execute: controls =>
      runTextToolTurn({
        controls,
        serviceName: MICROSOFT_COPILOT_NAME,
        transport: createCopilotTransport({
          chat,
          onSignedOut,
          tokens: state.tokens,
          allowance: state.allowance
        }),
        tools: projectTools(controls.request.projectRoot),
        memory: state.memory,
        session: controls.request.resumeSessionId
      })
  });
}
