import { AgentChoiceKind } from "@/shared/src/agent-contract.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import type { PadeChanges } from "@/shared/src/host/pade/pade-changes.ts";
import type { RecentChats } from "@/shared/src/host/recents/recents-store.ts";
import { chatViewOf, stepKeyOf, stepViewOf } from "@/shared/src/host/views/view-builders.ts";
import type { AgentCatalog, ChatChoices } from "@/shared/src/host/views/view-builders.ts";
import type { StepMemory } from "@/shared/src/host/webview/step-memory.ts";
import type { RemoteLogos } from "@/shared/src/node/model-icons/remote-logos.ts";
import type { StaleFromView } from "@/shared/src/protocol/index.ts";
import { currentStep, stepCount } from "@/shared/src/session/index.ts";
import type { SessionSnapshot } from "@/shared/src/session/index.ts";
import type { WalkthroughSettings } from "@/shared/src/settings/index.ts";
import { MicMode } from "@/shared/src/settings/settings-model.ts";

import { agentCatalog, withLogos } from "./agent-catalog.ts";

/** Sends what the session holds to the chat page, to the step card and to the editor, and the actions' state. */
export function createPublisher({
  ports,
  logos,
  steps,
  recents,
  pade,
  settings,
  stepSettings,
  staleFrom
}: {
  ports: HostPorts;
  /** Absent where the host has no folder to keep logos in. */
  logos: RemoteLogos | undefined;
  steps: StepMemory;
  recents: RecentChats;
  pade: PadeChanges;
  settings: () => WalkthroughSettings;
  stepSettings: () => WalkthroughSettings;
  staleFrom: () => StaleFromView | undefined;
}) {
  const catalog: AgentCatalog = logos
    ? withLogos({
        catalog: agentCatalog,
        logos
      })
    : agentCatalog;
  let shownKey: string | undefined;
  /** The step brought back by a swap or a restart, which is not read aloud on its own. */
  let restoredKey: string | undefined;
  let isRestoring = false;

  function choicesOf(chosen: WalkthroughSettings) {
    return {
      choice: chosen.agent,
      canAddAgent: ports.addAgent !== undefined,
      canManageModels: ports.manageModels !== undefined,
      modelOf: agent => chosen.model(agent),
      effortOf: agent => chosen.effort(agent),
      baseUrlOf: agent => chosen.baseUrl(agent),
      recents: recents.summaries(),
      isMicEnabled: chosen.micMode !== MicMode.OFF,
      isAutoRegenerate: chosen.isAutoRegenerate,
      padeStatus: pade.status(),
      staleFrom: staleFrom()
    } satisfies ChatChoices;
  }

  /** The chat page alone. */
  function publishChat(snapshot: SessionSnapshot) {
    ports.chat.showState(
      chatViewOf({
        snapshot,
        choices: choicesOf(settings()),
        catalog
      })
    );
  }

  function publishContext(snapshot: SessionSnapshot) {
    const { cursor } = snapshot;
    ports.onContext({
      canNext: cursor !== undefined && cursor.stepIndex < stepCount(snapshot) - 1,
      canPrevious: cursor !== undefined && cursor.stepIndex > 0,
      isEditorShown: ports.presenter?.isEnabled ?? true
    });
  }

  function presentStep(snapshot: SessionSnapshot) {
    const step = currentStep(snapshot);
    const key = stepKeyOf(snapshot);
    if (step === undefined || key === undefined) {
      shownKey = undefined;
      void ports.presenter?.clear();
      steps.close();
      return;
    }

    const isNewStep = shownKey !== key;
    shownKey = key;

    if (isNewStep) {
      const { presenter } = ports;
      restoredKey = isRestoring ? key : undefined;

      if (isRestoring && presenter?.restore) {
        void presenter.restore(step);
      } else {
        void presenter?.show(step);
      }
    }

    const chosen = stepSettings();
    // A step with an agent of its own offers that agent's efforts, whichever one the chat is on
    const own = chosen.agent;
    const view = stepViewOf({
      snapshot:
        own.kind === AgentChoiceKind.FIXED
          ? {
              ...snapshot,
              agent: own.agent
            }
          : snapshot,
      narration: {
        isEnabled: chosen.narration.isEnabled,
        isAutoPlay: chosen.narration.isAutoPlay && key !== restoredKey
      },
      catalog,
      choices: choicesOf(chosen)
    });
    if (view !== undefined) {
      steps.showStep(view);
    }
  }

  return {
    publish(snapshot: SessionSnapshot) {
      publishChat(snapshot);
      presentStep(snapshot);
      publishContext(snapshot);
    },
    /** What `restore` publishes was on screen before: no keyboard is taken and nothing starts playing. */
    quietly(restore: () => void) {
      isRestoring = true;

      try {
        restore();
      } finally {
        isRestoring = false;
      }
    },
    publishContext
  };
}
