import type { z } from "zod";

import { agentNamesOf, PROVIDER_AGENTS } from "@/shared/src/host/agent-catalog.ts";
import { isClipCommand } from "@/shared/src/host/audio/host-clip-playback.ts";
import { handOverSchema } from "@/shared/src/host/core/hand-over.ts";
import { saveEffortChoice, saveModelChoice } from "@/shared/src/host/core/model-choice.ts";
import { readAnswerAloud } from "@/shared/src/host/core/read-aloud.ts";
import { pressMic } from "@/shared/src/host/core/voice-input.ts";
import { createHostParts } from "@/shared/src/host/host-parts.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { routeMessage } from "@/shared/src/host/webview/message-router.ts";
import type { HostActions } from "@/shared/src/host/webview/message-router.ts";
import type { AgentId, VoiceName, VoiceProvider } from "@/shared/src/index.ts";
import { tellAccount } from "@/shared/src/node/index.ts";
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
    onPadeChange: settingsChanged
  });
  const { session, publisher, publish } = parts;

  function settingsChanged() {
    parts.stale.followSwitch();
    publish();
    // Another agent may be picked now
    void session.refresh();
  }

  async function refreshAgents() {
    parts.sources.refresh();
    await session.refresh();
  }

  // An agent installed or removed while the editor runs shows in the chat's list, and wherever else agents are drawn
  const agentWatch = parts.sources.watch(() => {
    void refreshAgents().then(parts.tellAgentListeners);
  });

  /** The agent's own logo once it is downloaded, as the chat's model menu shows it. */
  function agentLogo(agent: AgentId) {
    return parts.logos?.logoOf({
      model: [],
      agent: agentNamesOf(agent)
    });
  }

  /** Shows a chat that was on screen before a swap or a restart, at its step, without playing or taking focus. */
  function restore(chat: SwapState) {
    publisher.quietly(() => {
      session.takeOver(chat);
    });
  }

  const actions: HostActions = {
    next: session.next,
    previous: session.previous,
    goTo: session.goTo,
    cancel: session.cancel,
    reset: session.reset,
    ask: session.ask,
    stepReply: session.reply,
    openRecent: session.openChat,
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
      void agentWatch.look();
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
    refreshPade: parts.pade.refresh,
    setAutoRegenerate(isOn) {
      void ports.config.writer.update(CONFIG_KEYS.AUTO_REGENERATE, isOn).then(() => {
        publish();
        parts.stale.followSwitch();
      });
    },
    setModel(change) {
      void saveModelChoice({
        config: ports.config,
        useOwnChoice: parts.pade.useOwnChoice,
        change
      });
    },
    setEffort(change) {
      void saveEffortChoice({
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
        ports,
        turn,
        snapshot: session.current,
        narration: parts.voiceAccounts,
        settings: parts.settings().narration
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
    narrate: parts.narrateCurrentStep,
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
      ports.audio?.handle(message);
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
    apiKeys: parts.apiKeys,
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
      agentWatch.stop();
      parts.stopModelWatch();
      parts.logos?.dispose();
      parts.editorModelWatch?.dispose();
      ports.audio?.dispose();
      parts.voiceTyping?.dispose();
      parts.voiceAccounts.dispose();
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
    /** What the next version of the code goes on with; an answer still coming is let go of for it. */
    handOver() {
      const { agent, offeredAgents } = session.current;
      return {
        chat: session.keptForSwap(),
        run: session.handOverRun(),
        found: {
          agent,
          offeredAgents,
          pade: parts.pade.known()
        }
      } satisfies z.input<typeof handOverSchema>;
    },
    /** Goes on where an earlier version of the code left off, showing what it knew until this one has looked itself. */
    takeOver(left: unknown) {
      const { chat, run, found } = handOverSchema.safeParse(left).data ?? {};
      if (found !== undefined) {
        const { agent, offeredAgents, pade } = found;
        parts.pade.adopt(pade);
        parts.store.update(snapshot => ({
          ...snapshot,
          agent,
          offeredAgents
        }));
      }

      if (chat !== undefined) {
        restore(chat);
      }

      if (run !== undefined) {
        session.resumeRun(run);
      }
    },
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
    /** Calls `listener` as a logo arrives and as an agent is installed or removed; answers what stops it. */
    onAgentsChange(listener: () => void) {
      parts.agentListeners.add(listener);
      return () => {
        parts.agentListeners.delete(listener);
      };
    },
    /** Looks for the agents now, without waiting to be told of a change; the listeners hear when it finds others. */
    lookForAgents: agentWatch.look,
    /** Waits until the logos' catalogs are read, so `agentLogo` answers for every agent they name. */
    async loadLogos() {
      await parts.logos?.load();
    },
    agentLogo,
    /** The logo a voice's company has in the model menu, once it is downloaded. */
    providerLogo: (provider: VoiceProvider) => agentLogo(PROVIDER_AGENTS[provider]),
    /** Reads the agents again now, and once more when a look at the newest PATH finds others. */
    refreshAgents() {
      void agentWatch.look();
      return refreshAgents();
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
    signInToVoices: parts.voiceAccounts.signIn,
    signOutOfVoices: parts.voiceAccounts.signOut,
    tellVoiceAccount: tellAccount,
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
