import { agentCatalog, withLogos } from "@/shared/src/host/agent-catalog.ts";
import { isClipCommand } from "@/shared/src/host/audio/host-clip-playback.ts";
import { forwardedActions } from "@/shared/src/host/core/forwarded-actions.ts";
import { saveEffortChoice, saveModelChoice } from "@/shared/src/host/core/model-choice.ts";
import { readAnswerAloud } from "@/shared/src/host/core/read-aloud.ts";
import { pressMic } from "@/shared/src/host/core/voice-input.ts";
import { createHostParts } from "@/shared/src/host/host-parts.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { routeMessage } from "@/shared/src/host/webview/message-router.ts";
import type { HostActions } from "@/shared/src/host/webview/message-router.ts";
import type { AgentId, ChatId, TurnId, VoiceName } from "@/shared/src/index.ts";
import { parseWebviewMessage } from "@/shared/src/protocol/index.ts";
import type { WebviewMessage } from "@/shared/src/protocol/index.ts";
import { currentStep } from "@/shared/src/session/index.ts";
import type { SwapState } from "@/shared/src/session/index.ts";
import { CONFIG_KEYS } from "@/shared/src/settings/settings-model.ts";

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

  function stepSettings() {
    return parts.stepSettings();
  }

  function useOwnChoice() {
    parts.pade.useOwnChoice();
  }

  const actions: HostActions = {
    ...forwardedActions({
      ports,
      session
    }),
    ready() {
      publish();
      parts.steps.resend();
      void parts.pade.refresh();
      parts.promptFocus.resend();
    },
    reloadFrom({ turn, step }: { turn: TurnId; step: number }) {
      parts.stale.reload({
        turn,
        step,
        isInPlace: false
      });
    },
    requestChange(text: string) {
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
    setAutoRegenerate(isOn: boolean) {
      void ports.config.writer.update(CONFIG_KEYS.AUTO_REGENERATE, isOn).then(() => {
        publish();
        parts.stale.followSwitch();
      });
    },
    setModel(change) {
      saveModelChoice({
        config: ports.config,
        useOwnChoice,
        change
      });
    },
    setEffort(change) {
      saveEffortChoice({
        config: ports.config,
        useOwnChoice,
        stepSettings,
        chatAgent: session.current.agent,
        change
      });
    },
    async deleteRecent(id: ChatId) {
      await parts.recents.remove(id);
      publish();
    },
    clearRecents() {
      void parts.recents.clear().then(publish);
    },
    narrateAnswer(turn: TurnId) {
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
      void parts.narrator.narrateCurrentStep();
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
    settings: () => parts.settings(),
    /** What questions about a step are asked with. */
    stepSettings,
    /** A message from the chat page or the step card, validated and then routed to what it asks for. */
    handle(data: unknown) {
      const message = parseWebviewMessage(data);
      if (message !== undefined) {
        receive(message);
      }
    },
    receive,
    narrateCurrentStep: () => parts.narrator.narrateCurrentStep(),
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
      return parts.logos === undefined
        ? undefined
        : withLogos({
            catalog: agentCatalog,
            logos: parts.logos
          }).logoOf({
            agent,
            model: "",
            modelName: ""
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
