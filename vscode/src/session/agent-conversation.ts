import type { AgentBackend, AgentChoice, AgentEvent, AgentId, AgentRun, SessionId } from "@ide-code-walkthrough/shared";

import type { AgentDirectory, AnswerParser } from "@/vscode/src/ports/agent-ports.ts";
import type { WalkthroughSettings } from "@/vscode/src/settings/settings-model.ts";

import type { SessionStore } from "./session-store.ts";
import type { SessionSnapshot } from "./snapshot.ts";

export const NO_AGENT_MESSAGE =
  "No agent found. Install Claude Code, Codex, opencode, Copilot CLI or Gemini CLI, or pick an API agent in Settings";
export const NO_FOLDER_MESSAGE = "Open a folder first: the agent needs a project to read";

/** A PADE conversation to continue, by the agent that owns it; its session id is not the chat's own. */
export interface ResumeTarget {
  readonly agent: AgentId;
  readonly conversationId: SessionId;
}

export interface ConversationDeps {
  readonly store: SessionStore;
  readonly projectRoot: string | undefined;
  readonly directory: AgentDirectory;
  readonly parser: AnswerParser;
  readonly settings: () => WalkthroughSettings;
  /** Called once an answer is in the store, with the agent session to continue it with. */
  readonly onAnswered: (snapshot: SessionSnapshot, sessionId: SessionId | undefined) => void;
}

/** Runs the agent one prompt at a time and folds its events into the store. Only the newest run may write. */
export class AgentConversation {
  readonly #deps: ConversationDeps;
  #ownSessionId: SessionId | undefined;
  #run: AgentRun | undefined;
  #generation = 0;

  constructor(deps: ConversationDeps) {
    this.#deps = deps;
  }

  async send(prompt: string, target?: ResumeTarget): Promise<void> {
    const { store, projectRoot, settings } = this.#deps;
    if (projectRoot === undefined) {
      store.addTurn("agent", NO_FOLDER_MESSAGE);
      return;
    }

    const current = settings();
    const backend = await this.#resolve(
      target === undefined
        ? current.agent
        : {
            kind: "fixed",
            agent: target.agent
          }
    );
    if (backend === undefined) {
      store.addTurn("agent", NO_AGENT_MESSAGE);
      return;
    }

    this.cancel();
    this.#generation += 1;
    const runGeneration = this.#generation;
    store.update(snapshot => ({
      ...snapshot,
      isBusy: true,
      progress: `Asking ${backend.agent}`,
      streamingText: ""
    }));
    this.#run = backend.start(
      {
        projectRoot,
        prompt,
        resumeSessionId: target?.conversationId ?? this.#ownSessionId,
        model: current.model(backend.agent),
        effort: current.effort(backend.agent)
      },
      event => {
        this.#onEvent(event, runGeneration, target === undefined);
      }
    );
  }

  /** Works out which agent the next prompt goes to, so the chat can offer its models. */
  async refreshAgent(): Promise<void> {
    await this.#resolve(this.#deps.settings().agent);
  }

  /** Continues an earlier chat's agent session (undefined starts a new one) on the next prompt. */
  resume(sessionId: SessionId | undefined): void {
    this.cancel();
    this.#ownSessionId = sessionId;
    this.#generation += 1;
  }

  cancel(): void {
    this.#run?.cancel();
    this.#run = undefined;
    this.#generation += 1;
  }

  /** Forgets the conversation; the next prompt starts a new agent session. */
  forget(): void {
    this.cancel();
    this.#ownSessionId = undefined;
  }

  async #resolve(choice: AgentChoice): Promise<AgentBackend | undefined> {
    const { directory, store } = this.#deps;
    const [backend, offeredAgents] = await Promise.all([directory.resolve(choice), directory.offered()]);
    store.update(snapshot => ({
      ...snapshot,
      agent: backend?.agent,
      offeredAgents
    }));
    return backend;
  }

  #onEvent(event: AgentEvent, runGeneration: number, isOwn: boolean): void {
    const isStale = runGeneration !== this.#generation;
    if (isStale) {
      return;
    }

    const { store } = this.#deps;
    switch (event.type) {
      case "session":
        if (isOwn) {
          this.#ownSessionId = event.sessionId;
        }

        return;
      case "progress":
        store.update(snapshot => ({
          ...snapshot,
          progress: event.text
        }));
        return;
      case "delta":
        store.update(snapshot => ({
          ...snapshot,
          streamingText: snapshot.streamingText + event.text
        }));
        return;
      case "failed":
        this.#finish(`The agent failed: ${event.message}`);
        return;
      case "finished":
        if (isOwn && event.sessionId !== undefined) {
          this.#ownSessionId = event.sessionId;
        }

        this.#finish(event.text);
        return;
    }
  }

  #finish(agentText: string): void {
    const { store, parser, onAnswered } = this.#deps;
    this.#run = undefined;
    store.update(snapshot => ({
      ...snapshot,
      isBusy: false,
      progress: undefined,
      streamingText: ""
    }));
    const answer = parser.parse(agentText);
    const turn = store.addTurn("agent", answer.prose, answer.walkthrough);
    const hasSteps = (answer.walkthrough?.steps.length ?? 0) > 0;
    if (hasSteps) {
      store.update(snapshot => ({
        ...snapshot,
        cursor: {
          turn: turn.id,
          stepIndex: 0
        }
      }));
    }

    onAnswered(store.current, this.#ownSessionId);
  }
}
