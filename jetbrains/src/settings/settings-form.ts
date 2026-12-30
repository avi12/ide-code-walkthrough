import { homedir } from "node:os";

import {
  acpNameOf,
  apiProviderById,
  buildSubtitleSpans,
  BUILT_IN_AGENT_IDS,
  isAcpAgentId,
  KEY_PROVIDERS,
  SynthesisKind,
  voiceProviderSchema
} from "@ide-code-walkthrough/shared";
import type { AgentId, VoiceProvider } from "@ide-code-walkthrough/shared";
import { agentCatalog, installableAgents, landingPageOf, verifyProvider } from "@ide-code-walkthrough/shared/host";
import type { CoreHost, HostPorts, InstallableAgent } from "@ide-code-walkthrough/shared/host";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import {
  acpConfigPath,
  addRegistryAgent,
  CLI_REGISTRY_NAMES,
  isAcpCliTool,
  isCliTool,
  readAcpConfig,
  readPublicRegistry,
  registryCacheFile,
  removeAcpServer,
  stringRecordSchema,
  watchInstalls
} from "@ide-code-walkthrough/shared/node";
import type { Logo, RegistryAgent, SignInRequest } from "@ide-code-walkthrough/shared/node";
import { CONFIG_KEYS, readSettings, withEntry } from "@ide-code-walkthrough/shared/settings";
import type { ConfigKey } from "@ide-code-walkthrough/shared/settings";

import type { ModelFile } from "@/jetbrains/src/view/art/model-art.ts";
import { MILLISECONDS_PER_SECOND } from "@/shared/src/time.ts";

/** What came of asking to hear a sample. */
export const PreviewKind = {
  FAILED: "failed",
  READY: "ready"
} as const;

/** The messages for an agent's state: the word beside its name, and the tooltip's note. */
function statusMessages({ isOffered, isAcp, isApi }: { isOffered: boolean; isAcp: boolean; isApi: boolean }) {
  if (isAcp) {
    return ["jb_status_acp", "jb_status_acp_note"] as const;
  }

  if (isApi) {
    return isOffered
      ? (["jb_status_ready", "jb_status_ready_note"] as const)
      : (["jb_status_not_set_up", "jb_status_not_set_up_note"] as const);
  }

  return isOffered
    ? (["jb_status_installed", "jb_status_installed_note"] as const)
    : (["jb_status_not_found", "jb_status_not_found_note"] as const);
}

/** Where an agent of the Settings page is listed: run on this machine, or reached over a provider's API. */
export const AgentKind = {
  TOOL: "tool",
  PROVIDER: "provider"
} as const;
export type AgentKind = (typeof AgentKind)[keyof typeof AgentKind];

/** One agent of the Settings page; which one answers is picked in the chat. */
export interface AgentEntry {
  readonly agent: AgentId;
  readonly name: string;
  readonly kind: AgentKind;
  /** Whether it can be asked now: installed, or its key saved. */
  readonly isReady: boolean;
  /** Its state in a word, beside its name. */
  readonly status: string;
  /** What to know about it, as the row's tooltip. */
  readonly note: string;
  /** Its logo's file, once downloaded. */
  readonly iconSrc: string | undefined;
  readonly hasKeyField: boolean;
  /** Set for an agent reached over an API: where it is unless another address is typed. */
  readonly fallbackBaseUrl: string | undefined;
  /** Whether the row offers to install it from the ACP registry. */
  readonly canInstall: boolean;
  /** Whether it is one `acp.json` lists, which the row offers to take out. */
  readonly canRemove: boolean;
  /** Where to learn about and get an agent that is not installed, from the ACP registry. */
  readonly landingUrl: string | undefined;
  /** A provider's page that makes its API key, or its local server's download. */
  readonly setupPage: string | undefined;
}

/** Where a word starts: its place in the sample's text, and its time in the audio. */
interface PreviewWord {
  readonly character: number;
  readonly seconds: number;
}

/** Where each spoken word of `text` starts. */
function previewWords({ text, words }: Parameters<typeof buildSubtitleSpans>[0]) {
  const found: PreviewWord[] = [];
  let character = 0;
  for (const span of buildSubtitleSpans({
    text,
    words
  })) {
    const word = words[span.word];
    if (word !== undefined) {
      found.push({
        character,
        seconds: word.offsetMilliseconds / MILLISECONDS_PER_SECOND
      });
    }

    character += span.text.length;
  }

  return found;
}

/** Saves one setting from a part of the Settings page. */
export type SaveSetting = (change: { key: ConfigKey; value: unknown }) => Promise<void>;

/** The Settings page's model: reads the settings as form values, writes a change to its key, keeps the API keys. */
export function createSettingsForm({
  config: { reader, writer },
  host,
  logoFolder,
  modelFile
}: {
  config: HostPorts["config"];
  /** Asked each time: a hot swap puts another host in its place. */
  host: () => CoreHost;
  /** The downloaded logos' folder, which the ACP registry is kept in too. */
  logoFolder: string;
  modelFile: ModelFile;
}) {
  // Where the IDE lists the ACP agents it has
  const acpFile = acpConfigPath(homedir());

  function values() {
    const settings = readSettings(reader);
    return {
      // By provider id, as typed, so that a half-typed one stays in its field
      baseUrls: stringRecordSchema.parse(reader.get(CONFIG_KEYS.BASE_URLS)),
      isNarrationEnabled: settings.narration.isEnabled,
      isNarrationAutoPlay: settings.narration.isAutoPlay,
      narrationVoice: settings.narration.voice,
      narrationRate: settings.narration.rate,
      outputDevice: settings.narration.outputDevice,
      micMode: settings.micMode,
      isPadeReplyEnabled: settings.isPadeReplyEnabled
    };
  }

  /** Saves `value` under `key`; what does not fit the setting reads back as its default. */
  async function change({ key, value }: { key: ConfigKey; value: unknown }) {
    await writer.update(key, value);
    return values();
  }

  // The registry agents the last reading offered, so a row's Install finds its agent
  let installable: InstallableAgent[] = [];

  function logoFile(logo: Logo | undefined) {
    return logo === undefined ? undefined : modelFile({ logo: logo.dataUrl });
  }

  /** A tool's landing page, by its own name or the one the registry knows it by. */
  function landingOf({ agent, registry }: { agent: AgentId; registry: readonly RegistryAgent[] }) {
    const names = [agentCatalog.displayName(agent), ...(isCliTool(agent) ? [CLI_REGISTRY_NAMES[agent] ?? ""] : [])];
    return landingPageOf({
      registry,
      names
    });
  }

  function registryRow({ id, agent }: InstallableAgent) {
    return {
      agent: id,
      name: agent.name,
      kind: AgentKind.TOOL,
      isReady: false,
      status: translate("jb_status_not_installed"),
      note: agent.description ?? "",
      iconSrc: logoFile(host().agentLogo(id)),
      hasKeyField: false,
      fallbackBaseUrl: undefined,
      canInstall: true,
      canRemove: false,
      setupPage: undefined,
      landingUrl: agent.website ?? agent.repository ?? undefined
    } satisfies AgentEntry;
  }

  const form = {
    values,
    change,
    /** Checks a provider with the key typed for it (else the saved one) and the address typed for it. */
    async verify({ agent, typedKey }: { agent: AgentId; typedKey: string }) {
      const provider = apiProviderById(agent);
      if (provider === undefined) {
        return undefined;
      }

      return verifyProvider({
        provider,
        address: values().baseUrls[agent],
        key: typedKey.trim() || (await host().apiKeys.keyFor(provider))
      });
    },
    /** Takes an agent `acp.json` lists out of it, and reads the agents again. */
    async remove(agent: AgentId) {
      const name = acpNameOf(agent);
      if (name === undefined) {
        return;
      }

      await removeAcpServer({
        file: acpFile,
        name
      });
      await host().refreshAgents();
    },
    /** Adds a registry agent to `acp.json`; `signal` stops an add that is still downloading. */
    async install({ agent, signal }: { agent: AgentId; signal: AbortSignal }) {
      const found = installable.find(candidate => candidate.id === agent);
      if (found === undefined) {
        return;
      }

      await addRegistryAgent({
        agent: found.agent,
        signal
      });
      await host().refreshAgents();
    },
    /** The logo files of the voices' companies: those already downloaded, so `watchAgents` says when to ask again. */
    async providerIcons() {
      await host().loadLogos();
      return new Map(voiceProviderSchema.options.map(provider => [provider, logoFile(host().providerLogo(provider))]));
    },
    /** Every built-in agent, then the ACP agents found here, then what the registry offers to install. */
    async agents() {
      const [offered, registry] = await Promise.all([
        host().offeredAgents(),
        readPublicRegistry({ cacheFile: registryCacheFile(logoFolder) }).catch(() => []),
        host().loadLogos()
      ]);
      // The IDE answers for ACP agents: those it has are offered, and the ACP tools this extension knows are not listed
      const builtIn = BUILT_IN_AGENT_IDS.filter(agent => !isAcpCliTool(agent));
      const every = [...new Set<AgentId>([...builtIn, ...offered])];
      const added = new Set<string>(readAcpConfig(acpFile).servers.map(server => server.name));
      const listed = every.map(agent => {
        const provider = apiProviderById(agent);
        const hasKeyField = KEY_PROVIDERS.some(candidate => candidate.id === agent);
        const isOffered = offered.includes(agent);
        const [status, note] = statusMessages({
          isOffered,
          isAcp: isAcpAgentId(agent),
          isApi: provider !== undefined
        });
        return {
          agent,
          name: agentCatalog.displayName(agent),
          kind: provider === undefined ? AgentKind.TOOL : AgentKind.PROVIDER,
          isReady: isOffered,
          status: translate(status),
          note: translate(note),
          iconSrc: logoFile(host().agentLogo(agent)),
          hasKeyField,
          fallbackBaseUrl: provider === undefined ? undefined : (provider.defaultBaseUrl ?? ""),
          canInstall: false,
          canRemove: added.has(acpNameOf(agent) ?? ""),
          setupPage: provider?.setupPage,
          landingUrl:
            isOffered || provider !== undefined
              ? undefined
              : landingOf({
                  agent,
                  registry
                })
        } satisfies AgentEntry;
      });
      installable = installableAgents({
        registry,
        listedNames: listed.map(entry => entry.name)
      });
      return [...listed, ...installable.map(registryRow)];
    },
    /**
     * Calls `onChange` when what `agents` answers may differ: a logo arrived, or the tool of an agent not found was
     * installed. Answers what stops it.
     */
    watchAgents(onChange: () => void) {
      let stopInstalls: (() => void) | undefined;
      let isStopped = false;
      async function armInstalls() {
        const unready = (await form.agents()).filter(entry => !entry.isReady);

        stopInstalls?.();

        if (isStopped) {
          return;
        }

        stopInstalls = watchInstalls({
          commands: unready.map(entry => entry.agent).filter(isCliTool),
          environment: process.env,
          async onInstalled() {
            await host().refreshAgents();
            onChange();
            await armInstalls();
          }
        });
      }

      void armInstalls();
      const stopLogos = host().onLogosChange(onChange);
      return () => {
        isStopped = true;
        stopLogos();
        stopInstalls?.();
      };
    },
    chooseBaseUrl({ agent, address }: { agent: AgentId; address: string }) {
      return change({
        key: CONFIG_KEYS.BASE_URLS,
        value: withEntry({
          current: reader.get(CONFIG_KEYS.BASE_URLS),
          agent,
          value: address.trim() || undefined
        })
      });
    },
    /** The narration voices, and the companies that could not list theirs. */
    voices: () => host().narrationVoices(),
    /** Signs in to a company whose voices speak only for a signed-in listener. */
    signIn: (request: SignInRequest) => host().signInToVoices(request),
    signOut: (provider: VoiceProvider) => host().signOutOfVoices(provider),
    /** `text` said aloud in the chosen voice at the chosen speed. */
    async preview(text: string) {
      const result = await host().previewVoice(text);
      if (result.kind !== SynthesisKind.SPOKEN) {
        return {
          kind: PreviewKind.FAILED,
          message: result.reason
        };
      }

      const { clip } = result;
      return {
        kind: PreviewKind.READY,
        // The clip's MP3
        audio: Buffer.from(clip.audio).toString("base64"),
        words: previewWords({
          text,
          words: clip.words
        })
      };
    },
    async saveApiKey({ providerId, key }: { providerId: string; key: string }) {
      const provider = apiProviderById(providerId);
      if (provider === undefined || key.trim() === "") {
        return;
      }

      await host().apiKeys.set({
        provider,
        key
      });
      await host().refreshAgents();
    },
    async clearApiKey(providerId: string) {
      const provider = apiProviderById(providerId);
      if (provider === undefined) {
        return;
      }

      await host().apiKeys.clear(provider);
      await host().refreshAgents();
    }
  };
  return form;
}

export type SettingsForm = ReturnType<typeof createSettingsForm>;

/** What the Settings page shows, as plain values a form edits. */
export type FormValues = ReturnType<SettingsForm["values"]>;

/** What listening to a sample gives: its audio and where each word is, or why there is none. */
export type Preview = Awaited<ReturnType<SettingsForm["preview"]>>;

/** The logo files of the voices' companies. */
export type ProviderIcons = Awaited<ReturnType<SettingsForm["providerIcons"]>>;
