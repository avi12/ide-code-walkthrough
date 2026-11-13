import operatingSystem from "node:os";

import type { WalkthroughStep } from "@ide-code-walkthrough/shared";
import type { AgentId, ChatId, Effort, TurnId, VoiceName } from "@ide-code-walkthrough/shared";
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
import {
  AgentRegistry,
  isWindows10OrLater,
  MicrosoftCopilotBackend,
  newMicrosoftCopilotState
} from "@ide-code-walkthrough/shared/node";
import { createNarrationService } from "@ide-code-walkthrough/shared/node";
import type { NarrationService } from "@ide-code-walkthrough/shared/node";
import type { ReplyTarget, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import * as vscode from "vscode";

import { StepPresenter } from "@/vscode/src/editor/step-presenter.ts";
import { GlicSubscriptionEngine, nudgeSpeaker } from "@/vscode/src/glic/glic-voice-engine.ts";
import { openInDefaultBrowser, workspaceLineReader } from "@/vscode/src/glic/vscode-parts.ts";
import { narrationViewOf } from "@/vscode/src/narration/narration-view.ts";
import { sendToBridge } from "@/vscode/src/pade/bridge-client.ts";
import { detectPadeLink, IS_WINDOWS as isPadeHostWindows } from "@/vscode/src/pade/pade-detection.ts";
import { PadeReplies } from "@/vscode/src/pade/pade-replies.ts";
import type { PadeReplySink } from "@/vscode/src/pade/pade-replies.ts";
import { RecentChats } from "@/vscode/src/recents/recents-store.ts";
import { ApiKeys } from "@/vscode/src/secrets/api-keys.ts";
import { AgentConversation } from "@/vscode/src/session/agent-conversation.ts";
import { SessionStore } from "@/vscode/src/session/session-store.ts";
import { currentStep, stepCount } from "@/vscode/src/session/snapshot.ts";
import type { SessionSnapshot } from "@/vscode/src/session/snapshot.ts";
import { WalkthroughSession } from "@/vscode/src/session/walkthrough-session.ts";
import { chooseEffort, chooseModel, readSettings } from "@/vscode/src/settings/settings-model.ts";
import type { WalkthroughSettings } from "@/vscode/src/settings/settings-model.ts";
import { ProjectTools } from "@/vscode/src/tools/project-tools.ts";
import { chatViewOf, stepKeyOf, stepViewOf } from "@/vscode/src/views/view-builders.ts";
import { ApiKeyVoiceEngine } from "@/vscode/src/voice/api-key-voice-engine.ts";
import type { ObservableWalkthrough } from "@/vscode/src/voice/api-key-voice-engine.ts";
import { GeminiKeys } from "@/vscode/src/voice/gemini-keys.ts";
import { VoiceSession } from "@/vscode/src/voice/voice-session.ts";
import { voiceViewOf } from "@/vscode/src/voice/voice-view.ts";
import { openWebSocket } from "@/vscode/src/voice/web-socket-opener.ts";
import { WebviewVoiceAudio } from "@/vscode/src/voice/webview-voice-audio.ts";
import { ChatViewProvider } from "@/vscode/src/webview/chat-view-provider.ts";
import { routeMessage } from "@/vscode/src/webview/message-router.ts";
import type { HostActions } from "@/vscode/src/webview/message-router.ts";
import { StepPanel } from "@/vscode/src/webview/step-panel.ts";

import { agentCatalog } from "./agent-catalog.ts";
import { workspaceConfigReader, workspaceConfigWriter, workspaceProjectFiles } from "./vscode-adapters.ts";

const MIC_HINT_VOICE_TYPING =
  "Voice typing: use your system's dictation (on Windows, Win+H) while the chat box has focus.";

/** What a test (or another composition root) can swap: the agent registry and the narration service. */
export interface HostOptions {
  readonly registry?: AgentRegistry;
  readonly narration?: NarrationService;
}

const CONTEXT_CAN_NEXT = "codeWalkthrough.canNext";
const CONTEXT_CAN_PREVIOUS = "codeWalkthrough.canPrevious";
const PENDING_FOCUS_MS = 5000;
const NARRATION_OFF_HINT =
  "Narration is turned off. Turn on codeWalkthrough.narration.enabled to hear steps read aloud.";

/** Everything the extension does, wired in one place: the session, the two pages and the editor. */
export class WalkthroughHost implements HostActions, vscode.Disposable {
  readonly session: WalkthroughSession;
  readonly chat: ChatViewProvider;
  readonly apiKeys: ApiKeys;
  readonly geminiKeys: GeminiKeys;
  readonly voice: VoiceSession;
  readonly #voiceAudio: WebviewVoiceAudio;
  readonly #root: vscode.Uri | undefined;
  readonly #recents: RecentChats;
  readonly #registry: AgentRegistry;
  readonly #narration: NarrationService;
  readonly #panel: StepPanel;
  readonly #presenter: StepPresenter | undefined;
  readonly #config = workspaceConfigReader();
  readonly #disposables: vscode.Disposable[] = [];
  readonly #pade: PadeReplies;
  readonly #store: SessionStore;
  readonly #conversation: AgentConversation;
  #shownKey: string | undefined;
  #pendingFocus: { readonly text: string | null } | undefined;

  constructor(context: vscode.ExtensionContext, options: HostOptions = {}) {
    this.#narration = options.narration ?? createNarrationService();
    this.#root = vscode.workspace.workspaceFolders?.[0]?.uri;
    this.apiKeys = new ApiKeys(context.secrets, process.env);
    this.#recents = new RecentChats(context.workspaceState);
    this.#registry =
      options.registry ??
      new AgentRegistry({
        nonCliBackend: agent => (agent === "microsoft-copilot" ? this.#copilotBackend() : this.#apiBackend(agent))
      });
    const store = new SessionStore({
      turnId,
      newChatId
    });
    const conversation = new AgentConversation({
      store,
      projectRoot: this.#root?.scheme === "file" ? this.#root.fsPath : undefined,
      directory: {
        resolve: choice =>
          Promise.resolve(
            this.#registry.resolve({
              choice,
              preferred: undefined
            })
          ),
        offered: () => this.#offeredAgents()
      },
      parser: {
        parse: parseAnswer
      },
      settings: () => this.settings(),
      onAnswered: (snapshot, sessionId) => {
        void this.#recents.record({
          snapshot,
          session: sessionId
        });
        this.#publish(this.session.current);
      }
    });
    this.#store = store;
    this.#conversation = conversation;
    this.#pade = new PadeReplies({
      detect: () => (this.#root?.scheme === "file" ? detectPadeLink(this.#root.fsPath) : Promise.resolve(undefined)),
      send: (link, text) =>
        sendToBridge({
          link,
          text,
          isWindows: isPadeHostWindows
        }),
      isEnabled: () => this.settings().isPadeReplyEnabled,
      onChange: () => {
        this.#publish(this.session.current);
      }
    });
    this.session = new WalkthroughSession({
      store,
      conversation,
      prompts: {
        question: questionPrompt,
        followUp: followUpPrompt
      },
      history: this.#recents,
      async chooseAgent(agent) {
        if (agent !== undefined) {
          await workspaceConfigWriter().update("agent", agent);
        }
      }
    });
    this.chat = new ChatViewProvider(context.extensionUri, message => {
      this.#handle(message);
    });
    this.#panel = new StepPanel(this.chat);
    this.geminiKeys = new GeminiKeys(context.secrets, process.env);
    this.#voiceAudio = new WebviewVoiceAudio(
      message => {
        this.chat.post(message);
      },
      () => this.chat.workletUri()
    );
    const publishVoice = () => {
      this.#publishChat(this.session.current);
    };
    this.voice = new VoiceSession(
      {
        apiKey: new ApiKeyVoiceEngine({
          keys: this.geminiKeys,
          settings: () => this.settings().live,
          walkthrough: this.#voiceWalkthrough(),
          audio: this.#voiceAudio,
          openSocket: openWebSocket,
          onChange: publishVoice,
          warn(message) {
            void vscode.window.showWarningMessage(message);
          }
        }),
        subscription: new GlicSubscriptionEngine({
          walkthrough: this.#voiceWalkthrough(),
          settings: () => this.settings().live,
          readLines: workspaceLineReader(this.#root),
          speak: nudgeSpeaker({
            narration: this.#narration,
            isEnabled: () => this.settings().narration.isEnabled
          }),
          openExternal: openInDefaultBrowser,
          onChange: publishVoice,
          warn(message) {
            void vscode.window.showWarningMessage(message);
          }
        })
      },
      () => this.settings().live.engine,
      publishVoice
    );
    this.#presenter = this.#root === undefined ? undefined : new StepPresenter(this.#root);
    this.#disposables.push(
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration("codeWalkthrough")) {
          this.#publish(this.session.current);
        }
      })
    );
    this.session.subscribe(snapshot => {
      this.#publish(snapshot);
    });
    void this.session.refresh();
  }

  settings() {
    return readSettings(this.#config);
  }

  dispose() {
    this.voice.dispose();
    this.session.cancel();
    this.#presenter?.dispose();
    this.#panel.close();
    for (const disposable of this.#disposables) {
      disposable.dispose();
    }
  }

  async refreshAgents() {
    this.#registry.refresh();
    await this.session.refresh();
  }

  async narrateCurrentStep() {
    const snapshot = this.session.current;
    const step = currentStep(snapshot);
    const key = stepKeyOf(snapshot);
    const { narration } = this.settings();
    if (step === undefined || key === undefined || step.narration.trim() === "") {
      return;
    }

    if (!narration.isEnabled) {
      void vscode.window.showInformationMessage(NARRATION_OFF_HINT);
      return;
    }

    const result = await this.#narration.narrate({
      text: step.narration,
      voice: narration.voice,
      rate: narration.rate
    });
    if (stepKeyOf(this.session.current) !== key) {
      return;
    }

    this.#panel.post(
      result.kind === "ready"
        ? {
            type: "narration",
            data: narrationViewOf({
              key,
              text: step.narration,
              clip: result.outcome.clip
            })
          }
        : {
            type: "narrationFailed",
            data: {
              key,
              message: result.message
            }
          }
    );
  }

  readonly #copilotState = newMicrosoftCopilotState();

  #copilotBackend() {
    const root = this.#root;
    if (root === undefined) {
      return undefined;
    }

    const tools = new ProjectTools(workspaceProjectFiles(root));
    return new MicrosoftCopilotBackend({
      projectTools: () => tools,
      state: this.#copilotState
    });
  }

  #apiBackend(agent: string) {
    const provider = API_PROVIDERS.find(candidate => candidate.id === agent);
    const root = this.#root;
    if (provider === undefined || root === undefined) {
      return undefined;
    }

    const tools = new ProjectTools(workspaceProjectFiles(root));
    return new ApiAgentBackend(provider.id, {
      config: {
        baseUrl: target => baseUrlOrUndefined(this.settings().baseUrl(target.id)) ?? target.defaultBaseUrl,
        key: async target => apiKeyOrUndefined(await this.apiKeys.keyFor(target)),
        model: id => this.settings().model(id),
        effort: id => this.settings().effort(id)
      },
      projectTools: () => tools
    });
  }

  async #offeredAgents() {
    const withKeys = await Promise.all(
      API_PROVIDERS.map(async provider =>
        (await this.apiKeys.sourceOf(provider)) === "none" ? undefined : provider.id
      )
    );
    const copilot: readonly AgentId[] = isWindows10OrLater({
      platform: process.platform,
      release: operatingSystem.release()
    })
      ? ["microsoft-copilot"]
      : [];
    return [
      ...this.#registry.installed(),
      ...withKeys.filter(id => id !== undefined),
      ...copilot
    ] satisfies readonly AgentId[];
  }

  /** What a voice command drives: the session, with replies routed as the chat box routes them. */
  #voiceWalkthrough() {
    const { session } = this;
    const pade = this.#pade;
    return {
      get current() {
        return session.current;
      },
      get canReplyToPade() {
        return pade.routing().canReplyToPade;
      },
      ask(question) {
        void session.ask(question);
      },
      next: () => session.next(),
      previous: () => session.previous(),
      goTo: cursor => session.goTo(cursor),
      reply: (text, target) => {
        if (target === "PADE") {
          void this.#replyToPade({
            text,
            step: currentStep(session.current)
          });
        } else {
          void session.reply(text);
        }
      },
      cancel: () => session.cancel(),
      subscribe: listener => session.subscribe(listener)
    } satisfies ObservableWalkthrough;
  }

  #handle(message: WebviewMessage) {
    if (this.#voiceAudio.handle(message)) {
      return;
    }

    routeMessage({
      message,
      actions: this
    });
  }

  #publish(snapshot: SessionSnapshot) {
    this.#publishChat(snapshot);
    this.#presentStep({
      snapshot,
      settings: this.settings()
    });
    this.#publishContext(snapshot);
  }

  /** The chat page alone: voice captions change often, and the step page need not hear about each one. */
  #publishChat(snapshot: SessionSnapshot) {
    const settings = this.settings();
    this.chat.post({
      type: "state",
      data: chatViewOf({
        snapshot,
        choices: {
          choice: settings.agent,
          modelOf: agent => settings.model(agent),
          effortOf: agent => settings.effort(agent),
          recents: this.#recents.summaries(),
          isMicEnabled: settings.micMode !== "off",
          reply: this.#pade.routing(),
          voice: voiceViewOf({
            status: this.voice.current,
            isLive: settings.micMode === "geminiLive"
          })
        },
        catalog: agentCatalog
      })
    });
  }

  #publishContext(snapshot: SessionSnapshot) {
    const { cursor } = snapshot;
    const count = stepCount(snapshot);
    const canNext = cursor !== undefined && cursor.stepIndex < count - 1;
    const canPrevious = cursor !== undefined && cursor.stepIndex > 0;
    void vscode.commands.executeCommand("setContext", CONTEXT_CAN_NEXT, canNext);
    void vscode.commands.executeCommand("setContext", CONTEXT_CAN_PREVIOUS, canPrevious);
  }

  #presentStep({ snapshot, settings }: { snapshot: SessionSnapshot; settings: WalkthroughSettings }) {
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

    const view = stepViewOf({
      snapshot,
      narration: {
        isEnabled: settings.narration.isEnabled,
        isAutoPlay: settings.narration.isAutoPlay
      },
      catalog: agentCatalog,
      reply: this.#pade.routing()
    });
    if (view !== undefined) {
      this.#panel.post({
        type: "step",
        data: view
      });
    }
  }

  ready() {
    this.#publish(this.session.current);
    this.#panel.resend();
    void this.#pade.refresh();
    const pending = this.#pendingFocus;
    this.#pendingFocus = undefined;

    if (pending !== undefined) {
      this.chat.post({
        type: "focusPrompt",
        data: pending
      });
    }
  }

  /** Puts the cursor in the chat's prompt, with `text` in it when given; held for a page that is still loading. */
  focusPrompt(text: string | null) {
    const message = { text };
    this.#pendingFocus = message;
    setTimeout(() => {
      if (this.#pendingFocus === message) {
        this.#pendingFocus = undefined;
      }
    }, PENDING_FOCUS_MS).unref();
    this.chat.post({
      type: "focusPrompt",
      data: message
    });
  }

  /** Brings the chat, where the step's card lives, into view. */
  showStep() {
    void this.chat.reveal();
  }

  narrationVoices() {
    return this.#narration.voices();
  }

  async chooseVoice(voice: VoiceName) {
    await workspaceConfigWriter().update("narration.voice", voice);
  }

  ask(text: string) {
    if (this.#pade.routing().effective === "PADE") {
      void this.#replyToPade({
        text,
        step: undefined
      });
      return;
    }

    void this.session.ask(text);
  }

  stepReply(text: string) {
    if (this.#pade.routing().effective === "PADE") {
      void this.#replyToPade({
        text,
        step: currentStep(this.session.current)
      });
      return;
    }

    void this.session.reply(text);
  }

  setTarget(target: ReplyTarget) {
    this.#pade.setTarget(target);
  }

  async #replyToPade({ text, step }: { text: string; step: WalkthroughStep | undefined }) {
    const trimmed = text.trim();
    if (trimmed !== "") {
      await this.#pade.reply({
        text: trimmed,
        prompt: followUpPrompt({
          text: trimmed,
          step
        }),
        sink: this.#padeSink()
      });
    }
  }

  #padeSink() {
    return {
      addUserTurn: text => {
        this.#store.addTurn({
          role: "user",
          text
        });
      },
      addAgentNote: text => {
        this.#store.addTurn({
          role: "agent",
          text
        });
      },
      setBusy: progress => {
        this.#store.update(snapshot => ({
          ...snapshot,
          isBusy: progress !== undefined,
          progress
        }));
      },
      resume: (prompt, link) =>
        this.#conversation.send({
          prompt,
          target: {
            agent: link.agent,
            conversationId: link.conversationId
          }
        })
    } satisfies PadeReplySink;
  }

  goTo({ turn, stepIndex }: { turn: TurnId; stepIndex: number }) {
    this.session.goTo({
      turn,
      stepIndex
    });
  }

  setModel({ choice, model }: Parameters<HostActions["setModel"]>[0]) {
    const writer = workspaceConfigWriter();
    void (async () => {
      await writer.update("agent", choice.kind === "auto" ? "auto" : choice.agent);

      if (choice.kind === "fixed") {
        await chooseModel({
          reader: this.#config,
          writer,
          agent: choice.agent,
          model
        });
      }
    })();
  }

  setEffort(effort: Effort | undefined) {
    const agent = this.session.current.agent;
    if (agent !== undefined) {
      void chooseEffort({
        reader: this.#config,
        writer: workspaceConfigWriter(),
        agent,
        effort
      });
    }
  }

  openRecent(id: ChatId) {
    void this.session.openChat(id);
  }

  deleteRecent(id: ChatId) {
    void this.#recents.remove(id).then(() => {
      this.#publish(this.session.current);
    });
  }

  clearRecents() {
    void this.#recents.clear().then(() => {
      this.#publish(this.session.current);
    });
  }

  narrationFocus(sentence: number) {
    this.#presenter?.focusSentence(sentence);
  }

  openLink(url: URL) {
    void vscode.env.openExternal(vscode.Uri.parse(url.toString()));
  }

  next() {
    this.session.next();
  }

  previous() {
    this.session.previous();
  }

  cancel() {
    this.session.cancel();
  }

  reset() {
    this.session.reset();
  }

  mic() {
    const { micMode } = this.settings();
    if (micMode === "geminiLive") {
      this.voice.toggle();
      return;
    }

    if (micMode === "windowsVoiceTyping") {
      this.chat.post({
        type: "focusPrompt",
        data: {
          text: null
        }
      });
      void vscode.window.showInformationMessage(MIC_HINT_VOICE_TYPING);
    }
  }

  narrate() {
    void this.narrateCurrentStep();
  }
}
