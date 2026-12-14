import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import { sharedEditorModels } from "@/shared/src/agent/editor-models/editor-models.ts";
import type { AgentCatalog } from "@/shared/src/host/views/view-builders.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type { AgentId, WalkthroughStep } from "@/shared/src/index.ts";
import {
  acpNameOf,
  apiProviderById,
  AREA_LABEL_KEYS,
  baseUrlOrUndefined,
  editorVendorOf,
  EFFORT_LABEL_KEYS,
  findListed,
  inferredAreaName,
  isEditorAgentId,
  knownArea,
  modelName,
  modelSuggestions,
  sharedModelDiscovery,
  supportedEfforts,
  variantEfforts
} from "@/shared/src/index.ts";
import {
  CLI_DISPLAY_NAMES,
  CLI_REGISTRY_NAMES,
  isCliTool,
  MICROSOFT_COPILOT_NAME,
  sharedLocalModels
} from "@/shared/src/node/index.ts";
import type { LocalModels, RemoteLogos } from "@/shared/src/node/index.ts";
import type { AreaView } from "@/shared/src/protocol/index.ts";
import { areaId, OWN_AREA_ID } from "@/shared/src/protocol/index.ts";

export function displayNameOf(agent: AgentId) {
  const acpName = acpNameOf(agent);
  if (acpName !== undefined) {
    return acpName;
  }

  if (isEditorAgentId(agent)) {
    return translate("editor_models_name", sharedEditorModels.vendorName(agent) ?? agent);
  }

  if (isCliTool(agent)) {
    return CLI_DISPLAY_NAMES[agent];
  }

  if (agent === BuiltInAgentId.MICROSOFT_COPILOT) {
    return MICROSOFT_COPILOT_NAME;
  }

  return apiProviderById(agent)?.displayName ?? agent;
}

/** Every name an agent goes by, the ACP registry's first: its logo is looked up by them. */
function agentNamesOf(agent: AgentId) {
  const acpName = acpNameOf(agent);
  if (acpName !== undefined) {
    return [acpName.replace(/\s*\(.*\)$/, "")];
  }

  const vendor = editorVendorOf(agent);
  if (vendor !== undefined) {
    return [vendor, sharedEditorModels.vendorName(agent) ?? vendor];
  }

  const registryName = isCliTool(agent) ? CLI_REGISTRY_NAMES[agent] : undefined;
  return [...(registryName === undefined ? [] : [registryName]), agent, displayNameOf(agent)];
}

/** The catalog with the logos beside its names. */
export function withLogos({ catalog, logos }: { catalog: AgentCatalog; logos: Pick<RemoteLogos, "logoOf"> }) {
  return {
    ...catalog,
    logoOf: ({ agent, model, modelName }) =>
      logos.logoOf({
        model: model === "" ? [] : [model, modelName],
        agent: agentNamesOf(agent)
      })
  } satisfies AgentCatalog;
}

function areaOf(step: WalkthroughStep) {
  const name = step.area ?? inferredAreaName(step.file);
  if (name === undefined) {
    return null;
  }

  const known = knownArea(name);
  return {
    id: known === undefined ? OWN_AREA_ID : areaId(known),
    label: known === undefined ? name : translate(AREA_LABEL_KEYS[known])
  } satisfies AreaView | null;
}

/** The catalog over the tools' own model lists, which a test swaps for its own. */
export function createAgentCatalog(localModels: Pick<LocalModels, "listed"> & Partial<Pick<LocalModels, "defaultOf">>) {
  function listedOf(agent: AgentId) {
    return isEditorAgentId(agent) ? sharedEditorModels.listed(agent) : localModels.listed(agent);
  }

  return {
    displayName: displayNameOf,
    modelSuggestions: ({ agent, baseUrl }) =>
      modelSuggestions({
        agent,
        local: listedOf,
        discovered(provider) {
          const address = baseUrlOrUndefined(baseUrl) ?? provider.defaultBaseUrl;
          return address === undefined
            ? undefined
            : sharedModelDiscovery.cachedModels({
                provider,
                baseUrl: address,
                key: undefined
              });
        }
      }),
    modelName: ({ agent, model }) =>
      modelName({
        model,
        listed: listedOf(agent)
      }),
    defaultModelName(agent, baseUrl) {
      if (isEditorAgentId(agent)) {
        return sharedEditorModels.defaultOf(agent)?.name;
      }

      const told = localModels.defaultOf?.(agent);
      const listedDefault =
        told === undefined
          ? undefined
          : findListed({
              model: told.id,
              listed: localModels.listed(agent)
            });
      const toldName = listedDefault?.name ?? told?.name;
      if (toldName !== undefined) {
        return toldName;
      }

      const provider = apiProviderById(agent);
      const address = baseUrlOrUndefined(baseUrl) ?? provider?.defaultBaseUrl;
      // A provider with no model of its own is sent the first one its server lists
      const listedFirst =
        provider === undefined || address === undefined
          ? undefined
          : sharedModelDiscovery.cachedModels({
              provider,
              baseUrl: address,
              key: undefined
            })?.[0];
      const model = told?.id ?? provider?.defaultModel ?? listedFirst;
      return model === undefined
        ? undefined
        : modelName({
            model,
            listed: localModels.listed(agent)
          });
    },
    supportedEfforts(agent, model) {
      const asked = model ?? localModels.defaultOf?.(agent)?.id;
      const entry =
        asked === undefined
          ? undefined
          : findListed({
              model: asked,
              listed: listedOf(agent)
            });
      return variantEfforts(entry) ?? supportedEfforts(agent);
    },
    effortLabel: effort => translate(EFFORT_LABEL_KEYS[effort]),
    areaOf
  } satisfies AgentCatalog;
}

export const agentCatalog = createAgentCatalog(sharedLocalModels);
