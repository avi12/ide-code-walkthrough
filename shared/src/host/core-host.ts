import { agentCatalog, agentOfProvider, withLogos } from "@/shared/src/host/agent-catalog.ts";
import { isClipCommand } from "@/shared/src/host/audio/host-clip-playback.ts";
import { saveEffortChoice, saveModelChoice } from "@/shared/src/host/core/model-choice.ts";
import { readAnswerAloud } from "@/shared/src/host/core/read-aloud.ts";
import { pressMic } from "@/shared/src/host/core/voice-input.ts";
import { createHostParts } from "@/shared/src/host/host-parts.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { routeMessage } from "@/shared/src/host/webview/message-router.ts";
import type { HostActions } from "@/shared/src/host/webview/message-router.ts";
import type { AgentId, VoiceName, VoiceProvider } from "@/shared/src/index.ts";
import { signInToProvider, signOutOfProvider } from "@/shared/src/node/index.ts";
import type { RemoteLogos, SignInRequest } from "@/shared/src/node/index.ts";
import { AGENT_DEFAULT_MODEL, parseWebviewMessage } from "@/shared/src/protocol/index.ts";
import type { WebviewMessage } from "@/shared/src/protocol/index.ts";
import { currentStep } from "@/shared/src/session/index.ts";
import type { SwapState } from "@/shared/src/session/index.ts";
import { CONFIG_KEYS } from "@/shared/src/settings/settings-model.ts";

/** The agent's own logo once it is downloaded, as the chat's model menu shows it. */
function logoOfAgent({ logos, agent }: { logos: RemoteLogos | undefined; agent: AgentId }) {
  return logos === undefined
    ? undefined
    : withLogos({
        catalog: agentCatalog,
        logos
      }).logoOf({
        agent,
        model: AGENT_DEFAULT_MODEL,
        modelName: ""
      });
}

/**
 * Everything either editor does: what the two pages and the editor ask of the session.
 * `overrides` replace page actions an editor handles its own way; messages are routed to them too.
 */
export function createCoreHost({ ports, overrides = {} }: { ports: HostPorts; overrides?: Partial<HostActions> }) {
  const parts = createHostParts({
    ports,
    onPadeChange() {
      settingsChanged();
    }
  });
  const { session, apiKeys, publisher } = parts;

  function publish() {
    publisher.publish(session.current);
  }

  function settingsChanged() {
    parts.stale.followSwitch();
    publish();
    // Another agent may be picked now
    void session.refresh();
  }

  function restore(chat: SwapState) {
    publisher.quietly(() => {
      session.takeOver(chat);
    });
  }

  const actions: HostActions = {
    next() {
      session.next();
    },
    previous() {
      session.previous();
    },
    goTo(cursor) {
      session.goTo(cursor);
    },
    cancel() {
      session.cancel();
    },
    reset() {
      session.reset();
    },
    ask(text) {
      void session.ask(text);
    },
    stepReply(text) {
      void session.reply(text);
    },
    openRecent(id) {
      void session.openChat(id);
    },
    narrationFocus(sentence) {
      void ports.presenter?.focusSentence(sentence);
    },
    openLink(url) {
      void ports.openExternal(url.toString());
    },
    addAgent() {
      ports.addAgent?.();
    },
    manageModels() {
      ports.manageModels?.();
    },
    openDiagram(source) {
      void ports.openDiagram?.(source);
    },
    ready() {
      publish();
      parts.steps.resend();
      void parts.pade.refresh();
      parts.promptFocus.resend();
    },
    reloadFrom({ turn, step }) {
      parts.stale.reload({
        turn,
        step,
        isInPlace: false
      });
    },
    requestChange(text) {
      const { cursor } = session.current;
      const step = currentStep(session.current);
      if (cursor === undefined || step === undefined) {
        return;
      }

      void parts.pade.request({
        text,
        step,
        record(message) {
          parts.store.addStepMessage({
            target: cursor,
            message
          });
        }
      });
    },
    refreshPade() {
      void parts.pade.refresh();
    },
    setAutoRegenerate(isOn) {
      void ports.config.writer.update(CONFIG_KEYS.AUTO_REGENERATE, isOn).then(() => {
        publish();
        parts.stale.followSwitch();
      });
    },
    setModel(change) {
      saveModelChoice({
        config: ports.config,
        useOwnChoice: parts.pade.useOwnChoice,
        change
      });
    },
    setEffort(change) {
      saveEffortChoice({
        config: ports.config,
        useOwnChoice: parts.pade.useOwnChoice,
        stepSettings: parts.stepSettings,
        chatAgent: session.current.agent,
        change
      });
    },
    async deleteRecent(id) {
      await parts.recents.remove(id);
      publish();
    },
    clearRecents() {
      void parts.recents.clear().then(publish);
    },
    narrateAnswer(turn) {
      void readAnswerAloud({
        turn,
        snapshot: session.current,
        narration: parts.narration,
        settings: parts.settings().narration,
        playback: parts.clips,
        chat: ports.chat
      });
    },
    mic() {
      pressMic({
        ports,
        micMode: parts.settings().micMode,
        dictation: parts.dictation,
        voiceTyping: parts.voiceTyping
      });
    },
    narrate() {
      void parts.narrateCurrentStep();
    },
    /** Switches the step's lit lines and card off or on; the walkthrough itself carries on. */
    async toggleEditor() {
      const { presenter } = ports;
      if (presenter === undefined) {
        return;
      }

      await presenter.setEnabled(!presenter.isEnabled);
      publisher.publishContext(session.current);
    },
    ...overrides
  };

  function receive(message: WebviewMessage) {
    if (isClipCommand(message)) {
      parts.clips?.handle(message);
      return;
    }

    routeMessage({
      message,
      actions
    });
  }

  return {
    ...actions,
    session,
    apiKeys,
    settings: parts.settings,
    /** A message from the chat page or the step card, validated and then routed to what it asks for. */
    handle(data: unknown) {
      const message = parseWebviewMessage(data);
      if (message !== undefined) {
        receive(message);
      }
    },
    receive,
    narrateCurrentStep: parts.narrateCurrentStep,
    /** `isHandedOver`: a hot swap's next host takes the chat over, so the step card stays where it is. */
    dispose({ isHandedOver = false }: { isHandedOver?: boolean } = {}) {
      parts.stopModelWatch();
      parts.logos?.dispose();
      parts.editorModelWatch?.dispose();
      parts.clips?.dispose();
      parts.voiceTyping?.dispose();
      parts.stale.dispose();
      parts.pade.dispose();
      session.cancel();
      parts.sources.dispose();

      if (isHandedOver) {
        return;
      }

      parts.steps.close();
      void ports.presenter?.clear();
    },
    /** Shows a chat that was on screen before a swap or a restart, at its step, without playing or taking focus. */
    restore,
    /** Brings back the chat that was open when the host last stopped. */
    restoreOpenChat() {
      const chat = parts.openChat.read();
      if (chat !== undefined) {
        restore(chat);
      }
    },
    /** Puts the cursor in the chat's prompt, with `text` in it when given; held for a page that is still loading. */
    focusPrompt(text: string | null) {
      parts.promptFocus.focus({ text });
    },
    offeredAgents: () => parts.sources.offered(),
    /** Calls `listener` as each logo arrives; answers what stops it. */
    onLogosChange(listener: () => void) {
      parts.logoListeners.add(listener);
      return () => {
        parts.logoListeners.delete(listener);
      };
    },
    /** Waits until the logos' catalogs are read, so `agentLogo` answers for every agent they name. */
    async loadLogos() {
      await parts.logos?.load();
    },
    /** The agent's own logo once it is downloaded, as the chat's model menu shows it. */
    agentLogo(agent: AgentId) {
      return logoOfAgent({
        logos: parts.logos,
        agent
      });
    },
    /** The logo a voice's company has in the model menu, once it is downloaded. */
    providerLogo(provider: VoiceProvider) {
      return logoOfAgent({
        logos: parts.logos,
        agent: agentOfProvider(provider)
      });
    },
    async refreshAgents() {
      parts.sources.refresh();
      await session.refresh();
    },
    /** `text` as audio, in the chosen voice and at the chosen speed: what a step would sound like. */
    previewVoice(text: string) {
      const { voice, rate } = parts.settings().narration;
      return parts.narration.narrate({
        text,
        voice,
        rate
      });
    },
    narrationVoices: () => parts.narration.voices(),
    /** Opens a company's own sign-in in a browser window; resolves when it ended. */
    async signInToVoices(request: SignInRequest) {
      const result = await signInToProvider(request);
      parts.narration.forgetClips(request.provider);
      return result;
    },
    /** Lets go of a company's account on this computer. */
    async signOutOfVoices(provider: VoiceProvider) {
      const result = await signOutOfProvider(provider);
      parts.narration.forgetClips(provider);
      return result;
    },
    async chooseVoice(voice: VoiceName) {
      await ports.config.writer.update(CONFIG_KEYS.NARRATION_VOICE, voice);
      publish();
    },
    /** Shows the pages what the session holds now. */
    publish,
    /** A setting changed, from a picker or the settings page: the pages show what is chosen now. */
    settingsChanged,
    recentChats: () => parts.recents.summaries()
  };
}

/** The host either editor runs: what `createCoreHost` returns. */
export type CoreHost = ReturnType<typeof createCoreHost>;
