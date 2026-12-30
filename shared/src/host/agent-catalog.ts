import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import { sharedEditorModels } from "@/shared/src/agent/editor-models/editor-models.ts";
import type { AgentCatalog } from "@/shared/src/host/views/view-builders.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type { AgentId, ApiProvider, WalkthroughStep } from "@/shared/src/index.ts";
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
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import {
  CLI_DISPLAY_NAMES,
  CLI_REGISTRY_NAMES,
  isCliTool,
  MICROSOFT_COPILOT_NAME,
  sharedLocalModels
} from "@/shared/src/node/index.ts";
import type { LocalModels, RemoteLogos } from "@/shared/src/node/index.ts";
import { AGENT_DEFAULT_MODEL } from "@/shared/src/protocol/index.ts";
import type { AreaView } from "@/shared/src/protocol/index.ts";
import { areaId, OWN_AREA_ID } from "@/shared/src/protocol/index.ts";

function displayNameOf(agent: AgentId) {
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
export function agentNamesOf(agent: AgentId) {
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

/** The agent of the company a voice is from: one company shows one logo, whether it answers or reads aloud. */
export const PROVIDER_AGENTS = {
  [VoiceProvider.MICROSOFT]: BuiltInAgentId.MICROSOFT_COPILOT,
  [VoiceProvider.GOOGLE]: BuiltInAgentId.GEMINI_API,
  [VoiceProvider.CLAUDE]: BuiltInAgentId.ANTHROPIC_API,
  [VoiceProvider.CHATGPT]: BuiltInAgentId.OPENAI_API
} as const satisfies Record<VoiceProvider, AgentId>;

/** The catalog with the logos beside its names. */
export function withLogos(logos: RemoteLogos) {
  return {
    ...agentCatalog,
    logoOf: ({ agent, model, modelName }) =>
      logos.logoOf({
        model: model === AGENT_DEFAULT_MODEL ? [] : [model, modelName],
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

/** What the provider's server, at `baseUrl` or its own address, listed when it was last asked. */
function listedByServer({ provider, baseUrl }: { provider: ApiProvider; baseUrl: string | undefined }) {
  const address = baseUrlOrUndefined(baseUrl) ?? provider.defaultBaseUrl;
  return (
    address &&
    sharedModelDiscovery.cachedModels({
      provider,
      baseUrl: address,
      key: undefined
    })
  );
}

/** The catalog over the tools' own model lists, which a test swaps for its own. */
export function createAgentCatalog(localModels: Pick<LocalModels, "listed" | "defaultOf">) {
  function listedOf(agent: AgentId) {
    return isEditorAgentId(agent) ? sharedEditorModels.listed(agent) : localModels.listed(agent);
  }

  return {
    displayName: displayNameOf,
    modelSuggestions: ({ agent, baseUrl }) =>
      modelSuggestions({
        agent,
        local: listedOf,
        discovered: provider =>
          listedByServer({
            provider,
            baseUrl
          })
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

      const told = localModels.defaultOf(agent);
      const provider = apiProviderById(agent);
      // A provider with no model of its own is sent the first one its server lists
      const listedFirst =
        provider &&
        listedByServer({
          provider,
          baseUrl
        })?.[0];
      const model = told?.id ?? provider?.defaultModel ?? listedFirst;
      if (model === undefined) {
        return undefined;
      }

      const listed = localModels.listed(agent);
      return modelName({
        model,
        listed:
          told === undefined
            ? listed
            : [
                ...listed,
                {
                  ...told,
                  isListed: false
                }
              ]
      });
    },
    supportedEfforts(agent, model) {
      const asked = model ?? localModels.defaultOf(agent)?.id;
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
