// The parts a host is made of, built and wired to each other; what the host does with them is in `core-host.ts`.
import { sharedEditorModels } from "@/shared/src/agent/editor-models/editor-models.ts";
import { createAgentSources } from "@/shared/src/host/agent-sources.ts";
import { createPromptFocus } from "@/shared/src/host/core/prompt-focus.ts";
import { createStaleSteps } from "@/shared/src/host/core/stale-steps.ts";
import { createVoiceTyping } from "@/shared/src/host/core/voice-typing.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { narrateCurrentStep } from "@/shared/src/host/narration/step-narrator.ts";
import { createVoiceAccounts } from "@/shared/src/host/narration/voice-accounts.ts";
import type { PadeChanges } from "@/shared/src/host/pade/pade-changes.ts";
import { createPadeChanges } from "@/shared/src/host/pade/pade-link.ts";
import { createPublisher } from "@/shared/src/host/publisher.ts";
import { createOpenChat } from "@/shared/src/host/recents/open-chat.ts";
import { createRecentChats } from "@/shared/src/host/recents/recents-store.ts";
import { createApiKeys } from "@/shared/src/host/secrets/api-keys.ts";
import { createStepMemory } from "@/shared/src/host/webview/step-memory.ts";
import { newChatId, turnId } from "@/shared/src/index.ts";
import { createNarrationService, createRemoteLogos, sharedLocalModels } from "@/shared/src/node/index.ts";
import { systemDictation } from "@/shared/src/node/speech/system-dictation.ts";
import { createAgentConversation, createSessionStore, createWalkthroughSession } from "@/shared/src/session/index.ts";
import { CONFIG_KEYS, inheritFrom, readSettings, stepSettingsOf } from "@/shared/src/settings/index.ts";

/** Builds a host's parts; `onPadeChange` is what they ask of the host itself. */
export function createHostParts({ ports, onPadeChange }: { ports: HostPorts; onPadeChange: () => void }) {
  const narration = ports.options?.narration ?? createNarrationService();
  const voiceAccounts = createVoiceAccounts({
    narration,
    notifier: ports.notifier
  });
  const apiKeys = createApiKeys({
    vault: ports.vault,
    environment: ports.environment
  });
  const recents = createRecentChats(ports.memento);
  const openChat = createOpenChat(ports.memento);
  // Its type is written out: what it is made with asks the settings, which ask it
  const pade: PadeChanges = createPadeChanges({
    root: ports.root,
    isEnabled: () => settings().isPadeReplyEnabled,
    onChange: onPadeChange
  });

  function settings() {
    return inheritFrom({
      settings: readSettings(ports.config.reader),
      inherited: pade.inherited()
    });
  }

  /** What questions about a step are asked with. */
  function stepSettings() {
    return stepSettingsOf({
      settings: settings(),
      reader: ports.config.reader
    });
  }

  const sources = createAgentSources({
    files: ports.files,
    settings,
    apiKeys,
    notifier: ports.notifier,
    registry: ports.options?.registry,
    isAcpFromIde: ports.isAcpFromIde ?? false
  });
  const steps = createStepMemory(ports.step);
  const store = createSessionStore({
    turnId,
    newChatId
  });
  const promptFocus = createPromptFocus(ports.chat);

  /** Shows the pages what the session holds now. */
  function publish() {
    publisher.publish(session.current);
  }

  const stale = createStaleSteps({
    ports,
    store,
    session: () => session,
    conversation: () => conversation,
    settings,
    publish
  });

  const conversation = createAgentConversation({
    store,
    projectRoot: ports.root,
    directory: {
      resolve: choice => Promise.resolve(sources.registry.resolve(choice)),
      offered: sources.offered
    },
    settings,
    stepSettings,
    async onAnswered(answered) {
      await stale.tracking.resolveReliance(answered);
      void recents.record({
        snapshot: session.current,
        session: answered.sessionId
      });
      publish();
    }
  });
  const session = createWalkthroughSession({
    store,
    conversation,
    history: recents,
    async chooseAgent(agent) {
      if (agent !== undefined) {
        await ports.config.writer.update(CONFIG_KEYS.AGENT, agent);
      }
    }
  });
  // Who else draws the agents (the Settings page), told as a logo arrives and as an agent comes or goes
  const agentListeners = new Set<() => void>();

  function tellAgentListeners() {
    for (const listener of agentListeners) {
      listener();
    }
  }

  const logos =
    ports.logoFolder === undefined
      ? undefined
      : createRemoteLogos({
          folder: ports.logoFolder,
          onChange() {
            publish();
            tellAgentListeners();
          }
        });
  const publisher = createPublisher({
    ports,
    logos,
    steps,
    recents,
    pade,
    settings,
    stepSettings,
    staleFrom: () => stale.tracking.staleFrom()
  });
  // The tools' model lists are read in the background, so the pickers hear when one arrives
  const stopModelWatch = sharedLocalModels.onChange(publish);
  session.subscribe(snapshot => {
    stale.tracking.track(snapshot);
    publisher.publish(snapshot);
    openChat.keep(session);
  });
  // Which vendors are offered follows the editor's models, so the agents are looked at anew with each list
  const editorModelWatch =
    ports.editorModels &&
    sharedEditorModels.connect({
      source: ports.editorModels,
      onChange() {
        void session.refresh();
      }
    });
  void session.refresh();
  const { nativeFolder, speechFolder } = ports;
  const dictation = systemDictation();
  // Our own engine only where the system has no voice typing of its own
  const voiceTyping =
    dictation !== undefined || nativeFolder === undefined || speechFolder === undefined
      ? undefined
      : createVoiceTyping({
          ports,
          setup: {
            nativeFolder,
            modelFolder: speechFolder
          }
        });

  return {
    narration,
    voiceAccounts,
    apiKeys,
    recents,
    openChat,
    sources,
    steps,
    store,
    promptFocus,
    stale,
    pade,
    session,
    narrateCurrentStep: () =>
      narrateCurrentStep({
        ports,
        narration: voiceAccounts,
        snapshot: () => session.current,
        settings
      }),
    publisher,
    publish,
    logos,
    agentListeners,
    tellAgentListeners,
    stopModelWatch,
    editorModelWatch,
    settings,
    stepSettings,
    dictation,
    voiceTyping
  };
}
