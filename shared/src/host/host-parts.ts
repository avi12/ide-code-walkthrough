// The parts a host is made of, built and wired to each other; what the host does with them is in `core-host.ts`.
import { sharedEditorModels } from "@/shared/src/agent/editor-models/editor-models.ts";
import { createAgentSources } from "@/shared/src/host/agent-sources.ts";
import { createHostPublisher } from "@/shared/src/host/core/host-publisher.ts";
import { createHostSession } from "@/shared/src/host/core/host-session.ts";
import { createPromptFocus } from "@/shared/src/host/core/prompt-focus.ts";
import { createStaleSteps } from "@/shared/src/host/core/stale-steps.ts";
import { createVoiceTyping } from "@/shared/src/host/core/voice-typing.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { createStepNarrator } from "@/shared/src/host/narration/step-narrator.ts";
import type { PadeChanges } from "@/shared/src/host/pade/pade-changes.ts";
import { createPadeChanges } from "@/shared/src/host/pade/pade-link.ts";
import { createOpenChat } from "@/shared/src/host/recents/open-chat.ts";
import { createRecentChats } from "@/shared/src/host/recents/recents-store.ts";
import type { RecentChats } from "@/shared/src/host/recents/recents-store.ts";
import { createApiKeys } from "@/shared/src/host/secrets/api-keys.ts";
import { createStepMemory } from "@/shared/src/host/webview/step-memory.ts";
import { newChatId, turnId } from "@/shared/src/index.ts";
import {
  createEdgeEngine,
  createNarrationService,
  sharedLocalModels,
  voiceDiscoveryFile
} from "@/shared/src/node/index.ts";
import { systemDictation } from "@/shared/src/node/speech/system-dictation.ts";
import { createSessionStore } from "@/shared/src/session/index.ts";
import type { SessionSnapshot } from "@/shared/src/session/index.ts";
import { inheritFrom, readSettings, stepSettingsOf } from "@/shared/src/settings/index.ts";

/** Builds a host's parts; `onPadeChange` is what they ask of the host itself. */
export function createHostParts({ ports, onPadeChange }: { ports: HostPorts; onPadeChange: () => void }) {
  const narration =
    ports.options?.narration ??
    createNarrationService(
      createEdgeEngine(ports.logoFolder === undefined ? {} : { discoveryFile: voiceDiscoveryFile(ports.logoFolder) })
    );
  const apiKeys = createApiKeys({
    vault: ports.vault,
    environment: ports.environment
  });
  const recents = createRecentChats({ store: ports.memento });
  const openChat = createOpenChat(ports.memento);
  let pade: PadeChanges | undefined = undefined;

  function settings() {
    return inheritFrom({
      settings: readSettings(ports.config.reader),
      // Settings are read while the host is still being built, before there is a PADE link to ask
      inherited: pade?.inherited()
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
    registry: ports.options?.registry,
    nativeFolder: ports.nativeFolder,
    isAcpFromIde: ports.isAcpFromIde === true
  });
  const steps = createStepMemory(ports.step);
  const store = createSessionStore({
    turnId,
    newChatId
  });
  const promptFocus = createPromptFocus(ports.chat);
  const stale = createStaleSteps({
    ports,
    store,
    session: () => session,
    conversation: () => conversation,
    settings,
    publish() {
      publisher.publish(session.current);
    }
  });
  const padeChanges = createPadeChanges({
    root: ports.root,
    isEnabled: () => settings().isPadeReplyEnabled,
    onChange: onPadeChange
  });
  pade = padeChanges;

  async function afterAnswer({
    snapshot,
    sessionId
  }: {
    snapshot: SessionSnapshot;
    sessionId: Parameters<RecentChats["record"]>[0]["session"];
  }) {
    const { turn, fromIndex } = stale.tracking.takeAnsweredTurn(snapshot);
    await stale.tracking.resolveReliance({
      snapshot,
      turn,
      fromIndex
    });
    void recents.record({
      snapshot: session.current,
      session: sessionId
    });
    publisher.publish(session.current);
  }

  const { conversation, session } = createHostSession({
    ports,
    store,
    sources,
    recents,
    settings,
    stepSettings,
    onAnswered(snapshot, sessionId) {
      void afterAnswer({
        snapshot,
        sessionId
      });
    }
  });
  const clips = ports.audio?.clips;
  const narrator = createStepNarrator({
    ...(clips === undefined ? {} : { playback: clips }),
    narration,
    snapshot: () => session.current,
    settings,
    surface: steps,
    offHint: ports.hints.narrationOff,
    inform(message) {
      ports.notifier.info(message);
    }
  });
  // Who else draws the logos (the Settings page), told as one arrives
  const logoListeners = new Set<() => void>();
  const { publisher, logos } = createHostPublisher({
    ports,
    onLogosChange() {
      publisher.publish(session.current);
      for (const listener of logoListeners) {
        listener();
      }
    },
    steps,
    recents,
    pade: padeChanges,
    settings,
    stepSettings,
    staleFrom: () => stale.tracking.staleFrom()
  });
  // The tools' model lists are read in the background, so the pickers hear when one arrives
  const stopModelWatch = sharedLocalModels.onChange(() => {
    publisher.publish(session.current);
  });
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
    apiKeys,
    recents,
    openChat,
    sources,
    steps,
    store,
    promptFocus,
    stale,
    pade: padeChanges,
    session,
    clips,
    narrator,
    publisher,
    logos,
    logoListeners,
    stopModelWatch,
    editorModelWatch,
    settings,
    stepSettings,
    dictation,
    voiceTyping
  };
}
