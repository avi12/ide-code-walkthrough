import * as vscode from "vscode";
import type { AgentId, ChatId, Effort, ModelId, TurnId } from "@ide-code-walkthrough/shared";
import {
  API_PROVIDERS,
  ApiAgentBackend,
  apiKeyOrUndefined,
  baseUrlOrUndefined,
  followUpPrompt,
  newChatId,
  parseAnswer,
  questionPrompt,
  turnId
} from "@ide-code-walkthrough/shared";
import { AgentRegistry } from "@ide-code-walkthrough/shared/node";
import { createNarrationService } from "@ide-code-walkthrough/shared/node";
import type { NarrationService } from "@ide-code-walkthrough/shared/node";
import type { WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { StepPresenter } from "../editor/step-presenter.ts";
import { narrationViewOf } from "../narration/narration-view.ts";
import { RecentChats } from "../recents/recents-store.ts";
import { ApiKeys } from "../secrets/api-keys.ts";
import { AgentConversation } from "../session/agent-conversation.ts";
import { SessionStore } from "../session/session-store.ts";
import { currentStep } from "../session/snapshot.ts";
import type { SessionSnapshot } from "../session/snapshot.ts";
import { WalkthroughSession } from "../session/walkthrough-session.ts";
import { chooseEffort, chooseModel, readSettings } from "../settings/settings-model.ts";
import type { WalkthroughSettings } from "../settings/settings-model.ts";
import { ProjectTools } from "../tools/project-tools.ts";
import { chatViewOf, stepKeyOf, stepViewOf } from "../views/view-builders.ts";
import { ChatViewProvider } from "../webview/chat-view-provider.ts";
import { routeMessage } from "../webview/message-router.ts";
import type { HostActions } from "../webview/message-router.ts";
import { StepPanel } from "../webview/step-panel.ts";
import { agentCatalog } from "./agent-catalog.ts";
import { workspaceConfigReader, workspaceConfigWriter, workspaceProjectFiles } from "./vscode-adapters.ts";

const MIC_HINT_VOICE_TYPING = "Voice typing: use your system's dictation (on Windows, Win+H) while the chat box has focus.";
const MIC_HINT_LIVE = "Gemini Live voice is not available in the VS Code extension yet.";

/** Everything the extension does, wired in one place: the session, the two pages and the editor. */
export class WalkthroughHost implements HostActions, vscode.Disposable {
  readonly session: WalkthroughSession;
  readonly chat: ChatViewProvider;
  readonly apiKeys: ApiKeys;
  readonly #root: vscode.Uri | undefined;
  readonly #recents: RecentChats;
  readonly #registry: AgentRegistry;
  readonly #narration: NarrationService = createNarrationService();
  readonly #panel: StepPanel;
  readonly #presenter: StepPresenter | undefined;
  readonly #config = workspaceConfigReader();
  readonly #disposables: vscode.Disposable[] = [];
  #shownKey: string | undefined;

  constructor(context: vscode.ExtensionContext) {
    this.#root = vscode.workspace.workspaceFolders?.[0]?.uri;
    this.apiKeys = new ApiKeys(context.secrets, process.env);
    this.#recents = new RecentChats(context.workspaceState);
    this.#registry = new AgentRegistry({ nonCliBackend: (agent) => this.#apiBackend(agent) });
    const store = new SessionStore({ turnId, newChatId });
    const conversation = new AgentConversation({
      store,
      projectRoot: this.#root?.scheme === "file" ? this.#root.fsPath : undefined,
      directory: {
        resolve: (choice) => Promise.resolve(this.#registry.resolve(choice, undefined)),
        offered: () => this.#offeredAgents()
      },
      parser: { parse: parseAnswer },
      settings: () => this.settings(),
      onAnswered: (snapshot, sessionId) => {
        void this.#recents.record(snapshot, sessionId);
        this.#publish(this.session.current);
      }
    });
    this.session = new WalkthroughSession({
      store,
      conversation,
      prompts: { question: questionPrompt, followUp: followUpPrompt },
      history: this.#recents,
      chooseAgent: async (agent) => {
        if (agent !== undefined) {
          await workspaceConfigWriter().update("agent", agent);
        }
      }
    });
    this.chat = new ChatViewProvider(context.extensionUri, (message) => {
      this.#handle(message);
    });
    this.#panel = new StepPanel(
      context.extensionUri,
      (message) => {
        this.#handle(message);
      },
      () => {
        this.#shownKey = undefined;
      }
    );
    this.#presenter = this.#root === undefined ? undefined : new StepPresenter(this.#root);
    this.#disposables.push(
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration("codeWalkthrough")) {
          this.#publish(this.session.current);
        }
      })
    );
    this.session.subscribe((snapshot) => {
      this.#publish(snapshot);
    });
    void this.session.refresh();
  }

  settings(): WalkthroughSettings {
    return readSettings(this.#config);
  }

  dispose(): void {
    this.session.cancel();
    this.#presenter?.dispose();
    this.#panel.close();
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }
  }

  async refreshAgents(): Promise<void> {
    this.#registry.refresh();
    await this.session.refresh();
  }

  async narrateCurrentStep(): Promise<void> {
    const snapshot = this.session.current;
    const step = currentStep(snapshot);
    const key = stepKeyOf(snapshot);
    const { narration } = this.settings();
    if (step === undefined || key === undefined || !narration.isEnabled || step.narration.trim() === "") {
      return;
    }
    const result = await this.#narration.narrate({ text: step.narration, voice: narration.voice, rate: narration.rate });
    if (stepKeyOf(this.session.current) !== key) {
      return;
    }
    this.#panel.post(
      result.kind === "ready"
        ? { type: "narration", data: narrationViewOf(key, step.narration, result.outcome.clip) }
        : { type: "narrationFailed", data: { key, message: result.message } }
    );
  }

  #apiBackend(agent: string): ApiAgentBackend | undefined {
    const provider = API_PROVIDERS.find((candidate) => candidate.id === agent);
    const root = this.#root;
    if (provider === undefined || root === undefined) {
      return undefined;
    }
    const tools = new ProjectTools(workspaceProjectFiles(root));
    return new ApiAgentBackend(provider.id, {
      config: {
        baseUrl: (target) => baseUrlOrUndefined(this.settings().baseUrl(target.id)) ?? target.defaultBaseUrl,
        key: async (target) => apiKeyOrUndefined(await this.apiKeys.keyFor(target)),
        model: (id) => this.settings().model(id),
        effort: (id) => this.settings().effort(id)
      },
      projectTools: () => tools
    });
  }

  async #offeredAgents(): Promise<readonly AgentId[]> {
    const withKeys = await Promise.all(
      API_PROVIDERS.map(async (provider) => ((await this.apiKeys.sourceOf(provider)) === "none" ? undefined : provider.id))
    );
    return [...this.#registry.installed(), ...withKeys.filter((id) => id !== undefined)];
  }

  #handle(message: WebviewMessage): void {
    routeMessage(message, this);
  }

  #publish(snapshot: SessionSnapshot): void {
    const settings = this.settings();
    this.chat.post({
      type: "state",
      data: chatViewOf(
        snapshot,
        {
          choice: settings.agent,
          modelOf: (agent) => settings.model(agent),
          effortOf: (agent) => settings.effort(agent),
          recents: this.#recents.summaries(),
          isMicEnabled: settings.micMode !== "off"
        },
        agentCatalog
      )
    });
    this.#presentStep(snapshot, settings);
  }

  #presentStep(snapshot: SessionSnapshot, settings: WalkthroughSettings): void {
    const step = currentStep(snapshot);
    const key = stepKeyOf(snapshot);
    if (step === undefined || key === undefined) {
      this.#shownKey = undefined;
      this.#presenter?.clear();
      this.#panel.close();
      return;
    }
    const isNewStep = this.#shownKey !== key;
    this.#shownKey = key;
    if (isNewStep) {
      void this.#presenter?.show(step);
    }
    this.#panel.show();
    const view = stepViewOf(snapshot, { isEnabled: settings.narration.isEnabled, isAutoPlay: settings.narration.isAutoPlay }, agentCatalog);
    if (view !== undefined) {
      this.#panel.post({ type: "step", data: view });
    }
  }

  ready(): void {
    this.#publish(this.session.current);
  }

  ask(text: string): void {
    void this.session.ask(text);
  }

  stepReply(text: string): void {
    void this.session.reply(text);
  }

  goTo(turn: TurnId, stepIndex: number): void {
    this.session.goTo({ turn, stepIndex });
  }

  setModel(choice: Parameters<HostActions["setModel"]>[0], model: ModelId | undefined): void {
    const writer = workspaceConfigWriter();
    void (async () => {
      await writer.update("agent", choice.kind === "auto" ? "auto" : choice.agent);
      if (choice.kind === "fixed") {
        await chooseModel(this.#config, writer, choice.agent, model);
      }
    })();
  }

  setEffort(effort: Effort | undefined): void {
    const agent = this.session.current.agent;
    if (agent !== undefined) {
      void chooseEffort(this.#config, workspaceConfigWriter(), agent, effort);
    }
  }

  openRecent(id: ChatId): void {
    void this.session.openChat(id);
  }

  deleteRecent(id: ChatId): void {
    void this.#recents.remove(id).then(() => {
      this.#publish(this.session.current);
    });
  }

  clearRecents(): void {
    void this.#recents.clear().then(() => {
      this.#publish(this.session.current);
    });
  }

  narrationFocus(sentence: number): void {
    this.#presenter?.focusSentence(sentence);
  }

  openLink(url: URL): void {
    void vscode.env.openExternal(vscode.Uri.parse(url.toString()));
  }

  next(): void {
    this.session.next();
  }

  previous(): void {
    this.session.previous();
  }

  cancel(): void {
    this.session.cancel();
  }

  reset(): void {
    this.session.reset();
  }

  mic(): void {
    const { micMode } = this.settings();
    if (micMode === "geminiLive") {
      void vscode.window.showInformationMessage(MIC_HINT_LIVE);
      return;
    }
    if (micMode === "windowsVoiceTyping") {
      this.chat.post({ type: "focusPrompt", data: { text: null } });
      void vscode.window.showInformationMessage(MIC_HINT_VOICE_TYPING);
    }
  }

  narrate(): void {
    void this.narrateCurrentStep();
  }
}
