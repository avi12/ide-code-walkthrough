// What every agent backend (CLI, API, web) speaks, mirroring Kotlin `agent/AgentBackend.kt`.
import type { ModelId, SessionId } from "./model.ts";

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

/** Every agent the extension can ask: the CLIs, then the API agents (ids as in the Kotlin `AgentKind`). */
export const AGENT_IDS = [
  "claude",
  "codex",
  "opencode",
  "copilot",
  "gemini",
  "anthropic-api",
  "openai-api",
  "gemini-api",
  "meta-api",
  "xai-api",
  "mistral-api",
  "deepseek-api",
  "groq-api",
  "openrouter-api",
  "ollama",
  "lm-studio",
  "openai-compatible",
  "microsoft-copilot"
] as const;
export type AgentId = (typeof AGENT_IDS)[number];

/** The agent the user picked: one agent, or whichever installed CLI comes first. */
export type AgentChoice =
  | { readonly kind: "auto" }
  | {
      readonly kind: "fixed";
      readonly agent: AgentId;
    };

/** One headless invocation. `resumeSessionId` continues an earlier conversation of the same agent. */
export interface AgentRequest {
  readonly projectRoot: string;
  readonly prompt: string;
  readonly resumeSessionId: SessionId | undefined;
  readonly model: ModelId | undefined;
  readonly effort: Effort | undefined;
}

export type AgentEvent =
  | {
      readonly type: "session";
      readonly sessionId: SessionId;
    }
  | {
      readonly type: "progress";
      readonly text: string;
    }
  | {
      readonly type: "delta";
      readonly text: string;
    }
  | {
      readonly type: "finished";
      readonly text: string;
      readonly sessionId: SessionId | undefined;
    }
  | {
      readonly type: "failed";
      readonly message: string;
    };

/** One run; exactly one `finished` or `failed` event ends it. */
export interface AgentRun {
  cancel(): void;
}

export interface AgentBackend {
  readonly agent: AgentId;
  start({ request, onEvent }: { request: AgentRequest; onEvent: (event: AgentEvent) => void }): AgentRun;
}

/** One message to a chat service that cannot read files (an API): whole prompt in, whole reply out. */
export type ChatReply =
  | {
      readonly type: "answered";
      readonly text: string;
      readonly conversation: SessionId | undefined;
    }
  | {
      readonly type: "failed";
      readonly message: string;
    };

export interface ChatTransport {
  ask({ prompt, signal }: { prompt: string; signal: AbortSignal }): Promise<ChatReply>;
}
