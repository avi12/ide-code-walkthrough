import {
  acpNameOf,
  apiProviderById,
  buildSubtitleSpans,
  BUILT_IN_AGENT_IDS,
  isAcpAgentId,
  KEY_PROVIDERS,
  SynthesisKind
} from "@ide-code-walkthrough/shared";
import { voiceProviderSchema } from "@ide-code-walkthrough/shared";
import type {
  AcpAgentName,
  AgentId,
  OutputDevice,
  VoiceListing,
  VoiceName,
  VoiceProvider
} from "@ide-code-walkthrough/shared";
import { agentCatalog, installableAgents, landingPageOf, verifyProvider } from "@ide-code-walkthrough/shared/host";
import type { InstallableAgent } from "@ide-code-walkthrough/shared/host";
import type { ApiKeys } from "@ide-code-walkthrough/shared/host/secrets";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import {
  CLI_REGISTRY_NAMES,
  isAcpCliTool,
  isCliTool,
  stringRecordSchema,
  watchInstalls
} from "@ide-code-walkthrough/shared/node";
import type {
  NarrationService,
  RegistryAgent,
  SignInRequest,
  SignInResult,
  SignOutResult
} from "@ide-code-walkthrough/shared/node";
import { CONFIG_KEYS, readSettings, withEntry } from "@ide-code-walkthrough/shared/settings";
import type { ConfigKey, ConfigReader, ConfigWriter, MicMode } from "@ide-code-walkthrough/shared/settings";

const MILLISECONDS = 1000;

/** What came of asking to hear a sample. */
export const PreviewKind = {
  FAILED: "failed",
  READY: "ready"
} as const;

function agentStatus({ isOffered, isAcp, isApi }: { isOffered: boolean; isAcp: boolean; isApi: boolean }) {
  if (isAcp) {
    return {
      label: translate("jb_status_acp"),
      note: translate("jb_status_acp_note")
    };
  }

  if (isApi) {
    return isOffered
      ? {
          label: translate("jb_status_ready"),
          note: translate("jb_status_ready_note")
        }
      : {
          label: translate("jb_status_not_set_up"),
          note: translate("jb_status_not_set_up_note")
        };
  }

  return isOffered
    ? {
        label: translate("jb_status_installed"),
        note: translate("jb_status_installed_note")
      }
    : {
        label: translate("jb_status_not_found"),
        note: translate("jb_status_not_found_note")
      };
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

/** What the Settings page shows, as plain values a form edits. */
export interface FormValues {
  /** The addresses typed for providers, by provider id. */
  readonly baseUrls: Readonly<Record<string, string>>;
  readonly isNarrationEnabled: boolean;
  readonly isNarrationAutoPlay: boolean;
  readonly narrationVoice: VoiceName;
  readonly narrationRate: number;
  readonly outputDevice: OutputDevice | undefined;
  readonly micMode: MicMode;
  readonly isPadeReplyEnabled: boolean;
}

/** Where a word starts: its place in the sample's text, and its time in the audio. */
export interface PreviewWord {
  readonly character: number;
  readonly seconds: number;
}

/** What listening to a sample gives: its audio and where each word is, or why there is none. */
export type Preview =
  | {
      readonly kind: typeof PreviewKind.FAILED;
      readonly message: string;
    }
  | {
      readonly kind: typeof PreviewKind.READY;
      /** The clip's MP3, as base64. */
      readonly audio: string;
      readonly words: readonly PreviewWord[];
    };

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
        seconds: word.offsetMilliseconds / MILLISECONDS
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
  apiKeys,
  onKeysChanged,
  voices,
  signInToVoices,
  signOutOfVoices,
  preview: synthesize,
  offeredAgents,
  agentIcon,
  providerIcon,
  logosLoaded,
  onLogosChange,
  registryAgents,
  installAgent,
  addedAgents
}: {
  config: {
    reader: ConfigReader;
    writer: ConfigWriter;
  };
  apiKeys: () => ApiKeys;
  onKeysChanged: () => Promise<void>;
  voices: () => Promise<VoiceListing>;
  /** Opens a company's own sign-in in a browser window; resolves when it ended, which `signal` makes it do. */
  signInToVoices: (request: SignInRequest) => Promise<SignInResult>;
  /** Lets go of a company's account on this computer. */
  signOutOfVoices: (provider: VoiceProvider) => Promise<SignOutResult>;
  preview: (text: string) => ReturnType<NarrationService["narrate"]>;
  offeredAgents: () => Promise<readonly AgentId[]>;
  agentIcon: (agent: AgentId) => string | undefined;
  providerIcon: (provider: VoiceProvider) => string | undefined;
  /** Waits for the logos `agentIcon` draws from: the page asks once, as it opens. */
  logosLoaded: () => Promise<void>;
  /** Calls its listener as each logo arrives; answers what stops it. */
  onLogosChange: (listener: () => void) => () => void;
  /** The ACP registry's agents; none when it cannot be read. */
  registryAgents: () => Promise<readonly RegistryAgent[]>;
  /** Installs a registry agent where the IDE reads it too (`acp.json`). */
  installAgent: (options: { agent: RegistryAgent; signal: AbortSignal }) => Promise<unknown>;
  /** The names `acp.json` lists, and taking one out of it. */
  addedAgents: {
    names: () => readonly string[];
    remove: (name: AcpAgentName) => Promise<unknown>;
  };
}) {
  function values() {
    const settings = readSettings(reader);
    return {
      // The addresses as typed, so that a half-typed one stays in its field
      baseUrls: stringRecordSchema.parse(reader.get(CONFIG_KEYS.BASE_URLS)),
      isNarrationEnabled: settings.narration.isEnabled,
      isNarrationAutoPlay: settings.narration.isAutoPlay,
      narrationVoice: settings.narration.voice,
      narrationRate: settings.narration.rate,
      outputDevice: settings.narration.outputDevice,
      micMode: settings.micMode,
      isPadeReplyEnabled: settings.isPadeReplyEnabled
    } satisfies FormValues;
  }

  /** Saves `value` under `key`; what does not fit the setting reads back as its default. */
  async function change({ key, value }: { key: ConfigKey; value: unknown }) {
    await writer.update(key, value);
    return values();
  }

  // The registry agents the last reading offered, so a row's Install finds its agent
  let installable: InstallableAgent[] = [];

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
      iconSrc: agentIcon(id),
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
        address: form.values().baseUrls[agent],
        key: typedKey.trim() === "" ? await apiKeys().keyFor(provider) : typedKey.trim()
      });
    },
    /** Takes an agent `acp.json` lists out of it, and reads the agents again. */
    async remove(agent: AgentId) {
      const name = acpNameOf(agent);
      if (name === undefined) {
        return;
      }

      await addedAgents.remove(name);
      await onKeysChanged();
    },
    /** Adds a registry agent to `acp.json`; `signal` stops an add that is still downloading. */
    async install({ agent, signal }: { agent: AgentId; signal: AbortSignal }) {
      const found = installable.find(candidate => candidate.id === agent);
      if (found === undefined) {
        return;
      }

      await installAgent({
        agent: found.agent,
        signal
      });
      await onKeysChanged();
    },
    /** The logo files of the voices' companies: those already downloaded, so `watchAgents` says when to ask again. */
    async providerIcons() {
      await logosLoaded();
      return new Map(voiceProviderSchema.options.map(provider => [provider, providerIcon(provider)]));
    },
    /** Every built-in agent, then the ACP agents found here, then what the registry offers to install. */
    async agents() {
      const [offered, registry] = await Promise.all([offeredAgents(), registryAgents().catch(() => []), logosLoaded()]);
      // The IDE answers for ACP agents: those it has are offered, and the ACP tools this extension knows are not listed
      const builtIn = BUILT_IN_AGENT_IDS.filter(agent => !isAcpCliTool(agent));
      const every = [...new Set<AgentId>([...builtIn, ...offered])];
      const added = new Set(addedAgents.names());
      const listed = every.map(agent => {
        const provider = apiProviderById(agent);
        const hasKeyField = KEY_PROVIDERS.some(candidate => candidate.id === agent);
        const isOffered = offered.includes(agent);
        const status = agentStatus({
          isOffered,
          isAcp: isAcpAgentId(agent),
          isApi: provider !== undefined
        });
        return {
          agent,
          name: agentCatalog.displayName(agent),
          kind: provider === undefined ? AgentKind.TOOL : AgentKind.PROVIDER,
          isReady: isOffered,
          status: status.label,
          note: status.note,
          iconSrc: agentIcon(agent),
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
        const missing = (await form.agents()).filter(entry => !entry.isReady && isCliTool(entry.agent));

        stopInstalls?.();

        if (isStopped) {
          return;
        }

        stopInstalls = watchInstalls({
          commands: missing.flatMap(entry => (isCliTool(entry.agent) ? [entry.agent] : [])),
          environment: process.env,
          async onInstalled() {
            await onKeysChanged();
            onChange();
            await armInstalls();
          }
        });
      }

      void armInstalls();
      const stopLogos = onLogosChange(onChange);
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
          value: address.trim() === "" ? undefined : address.trim()
        })
      });
    },
    /** The narration voices, and the companies that could not list theirs. */
    voices,
    /** Signs in to a company whose voices speak only for a signed-in listener. */
    signIn: signInToVoices,
    signOut: signOutOfVoices,
    /** `text` said aloud in the chosen voice at the chosen speed. */
    async preview(text: string) {
      const result = await synthesize(text);
      if (result.kind !== SynthesisKind.SPOKEN) {
        return {
          kind: PreviewKind.FAILED,
          message: result.reason
        } satisfies Preview;
      }

      const { clip } = result;
      return {
        kind: PreviewKind.READY,
        audio: Buffer.from(clip.audio).toString("base64"),
        words: previewWords({
          text,
          words: clip.words
        })
      } satisfies Preview;
    },
    async saveApiKey({ providerId, key }: { providerId: string; key: string }) {
      const provider = apiProviderById(providerId);
      if (provider === undefined || key.trim() === "") {
        return;
      }

      await apiKeys().set({
        provider,
        key
      });
      await onKeysChanged();
    },
    async clearApiKey(providerId: string) {
      const provider = apiProviderById(providerId);
      if (provider === undefined) {
        return;
      }

      await apiKeys().clear(provider);
      await onKeysChanged();
    }
  };
  return form;
}

export type SettingsForm = ReturnType<typeof createSettingsForm>;

/** The logo files of the voices' companies. */
export type ProviderIcons = Awaited<ReturnType<SettingsForm["providerIcons"]>>;
