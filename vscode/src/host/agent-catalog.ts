import type { AgentId, WalkthroughStep } from "@ide-code-walkthrough/shared";
import {
  apiProviderById,
  AREA_LABELS,
  EFFORT_LABELS,
  inferredAreaName,
  knownArea,
  modelSuggestions,
  supportedEfforts
} from "@ide-code-walkthrough/shared";
import { CLI_DISPLAY_NAMES, isCliTool, MICROSOFT_COPILOT_NAME } from "@ide-code-walkthrough/shared/node";
import type { AreaView } from "@ide-code-walkthrough/shared/protocol";
import { areaId, OWN_AREA_ID } from "@ide-code-walkthrough/shared/protocol";

import type { AgentCatalog } from "@/vscode/src/views/view-builders.ts";

export function displayNameOf(agent: AgentId) {
  if (isCliTool(agent)) {
    return CLI_DISPLAY_NAMES[agent];
  }

  if (agent === "microsoft-copilot") {
    return MICROSOFT_COPILOT_NAME;
  }

  return apiProviderById(agent)?.displayName ?? agent;
}

function areaOf(step: WalkthroughStep) {
  const name = step.area ?? inferredAreaName(step.file);
  if (name === undefined) {
    return null;
  }

  const known = knownArea(name);
  return {
    id: known === undefined ? OWN_AREA_ID : areaId(known),
    label: known === undefined ? name : AREA_LABELS[known]
  } satisfies AreaView | null;
}

export const agentCatalog: AgentCatalog = {
  displayName: displayNameOf,
  modelSuggestions: agent =>
    modelSuggestions({
      agent,
      discovered: () => undefined
    }),
  supportedEfforts,
  effortLabel: effort => EFFORT_LABELS[effort],
  areaOf
};
