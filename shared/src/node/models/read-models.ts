import { execFile } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import operatingSystem from "node:os";
import path from "node:path";
import { promisify } from "node:util";

// Where each tool keeps its list of models. A tool with no such list, such as Copilot, offers only its default.
import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import type { AgentId } from "@/shared/src/agent-contract.ts";
import type { ListedModel } from "@/shared/src/agent/models/model-catalog.ts";
import { IS_WINDOWS } from "@/shared/src/host/os-audio/system/platform.ts";
import { spawnPlan } from "@/shared/src/node/agents/executable-locator.ts";
import { createLocator } from "@/shared/src/node/agents/program-search.ts";
import { agentHomes } from "@/shared/src/node/pade/detection/environment.ts";

import { defaultModelOf } from "./default-model.ts";
import type { DefaultModel } from "./default-model.ts";
import { parseAgyModels, parseClaudeCatalog, parseCodexCache, parseOpencodeModels } from "./parse-models.ts";
import { parseJsonModelSetting, parseTomlModelSetting } from "./parse-settings.ts";
import { createPublishedModels } from "./published-models.ts";
import { readSessionModel } from "./session-model.ts";

const LISTING_TIMEOUT_MS = 15_000;
const LISTING_OUTPUT_LIMIT_BYTES = 16 * 1024 * 1024;

export interface ModelSources {
  readonly variables: Readonly<Record<string, string | undefined>>;
  readonly home: string;
  /** What `opencode models --verbose` prints. */
  readonly opencodeOutput: () => Promise<string>;
  /** What `agy models` prints. */
  readonly agyOutput?: () => Promise<string>;
  /** The models of an agent that is a hosted API; none for any other. */
  readonly publishedModels?: (agent: AgentId) => Promise<readonly ListedModel[]>;
  /** The model an agent says a new session of it is on; absent means none is asked. */
  readonly sessionModel?: (agent: AgentId) => Promise<DefaultModel | undefined>;
}

async function runListing({ name, args }: { name: string; args: readonly string[] }) {
  const executable = createLocator()(name);
  if (executable === undefined) {
    return "";
  }

  const plan = spawnPlan({
    executable,
    args,
    isWindows: IS_WINDOWS
  });
  if ("error" in plan) {
    return "";
  }

  const { stdout } = await promisify(execFile)(plan.command, [...plan.args], {
    cwd: operatingSystem.homedir(),
    timeout: LISTING_TIMEOUT_MS,
    maxBuffer: LISTING_OUTPUT_LIMIT_BYTES,
    windowsHide: true,
    windowsVerbatimArguments: plan.isVerbatim
  });
  return stdout;
}

export const MACHINE_SOURCES: ModelSources = {
  variables: process.env,
  home: operatingSystem.homedir(),
  opencodeOutput: () =>
    runListing({
      name: "opencode",
      args: ["models", "--verbose"]
    }),
  agyOutput: () =>
    runListing({
      name: "agy",
      args: ["models"]
    }),
  publishedModels: createPublishedModels(),
  sessionModel: readSessionModel
};

/** The JSON files of a folder, newest first. */
async function newestJsonFiles(folder: string) {
  const names = (await readdir(folder)).filter(name => name.endsWith(".json"));
  const files = await Promise.all(
    names.map(async name => {
      const file = path.join(folder, name);
      return {
        file,
        modifiedAt: (await stat(file)).mtimeMs
      };
    })
  );
  return files.toSorted((first, second) => second.modifiedAt - first.modifiedAt).map(({ file }) => file);
}

/**
 * Claude Code's newest catalog that names its models. Beside each catalog it writes, at the same moment, a file of the
 * same shape that has only their ids; that one serves only when no other is there.
 */
async function readClaudeModels(folder: string) {
  let unnamed: readonly ListedModel[] = [];
  for (const file of await newestJsonFiles(folder)) {
    const models = parseClaudeCatalog(await readFile(file, "utf8"));
    const isNamed = models.some(({ name }) => name !== undefined);
    if (isNamed) {
      return models;
    }

    unnamed = unnamed.length > 0 ? unnamed : models;
  }

  return unnamed;
}

function homesOf({ variables, home }: ModelSources) {
  return agentHomes({
    variables,
    home,
    join: path.join
  });
}

async function readListed({ agent, sources }: { agent: AgentId; sources: ModelSources }) {
  const homes = homesOf(sources);
  switch (agent) {
    case BuiltInAgentId.CLAUDE:
      return readClaudeModels(path.join(homes.claude, "cache", "model-catalog"));

    case BuiltInAgentId.CODEX:
      return parseCodexCache(await readFile(path.join(homes.codex, "models_cache.json"), "utf8"));

    case BuiltInAgentId.OPENCODE:
      return parseOpencodeModels(await sources.opencodeOutput());

    case BuiltInAgentId.AGY:
      return parseAgyModels((await sources.agyOutput?.()) ?? "");

    default:
      return (await sources.publishedModels?.(agent)) ?? ([] satisfies readonly ListedModel[]);
  }
}

/** The agent's models; none when its list is missing or unreadable. */
export async function readLocalModels({ agent, sources }: { agent: AgentId; sources: ModelSources }) {
  try {
    return await readListed({
      agent,
      sources
    });
  } catch {
    return [] satisfies ListedModel[];
  }
}

async function readConfigured({ agent, sources }: { agent: AgentId; sources: ModelSources }) {
  const homes = homesOf(sources);
  switch (agent) {
    case BuiltInAgentId.CLAUDE:
      return (
        sources.variables["ANTHROPIC_MODEL"] ??
        parseJsonModelSetting(await readFile(path.join(homes.claude, "settings.json"), "utf8"))
      );

    case BuiltInAgentId.CODEX:
      return parseTomlModelSetting(await readFile(path.join(homes.codex, "config.toml"), "utf8"));

    case BuiltInAgentId.OPENCODE:
      return parseJsonModelSetting(
        await readFile(path.join(sources.home, ".config", "opencode", "opencode.json"), "utf8")
      );

    case BuiltInAgentId.COPILOT:
      return (
        sources.variables["COPILOT_MODEL"] ??
        parseJsonModelSetting(await readFile(path.join(sources.home, ".copilot", "settings.json"), "utf8"))
      );

    default:
      return undefined;
  }
}

async function askSession({ agent, sources }: { agent: AgentId; sources: ModelSources }) {
  try {
    return await sources.sessionModel?.(agent);
  } catch {
    return undefined;
  }
}

/**
 * The model the tool answers with when none is asked for: what a session of it says, else what its settings name;
 * undefined when it tells neither way.
 */
export async function readDefaultModel({ agent, sources }: { agent: AgentId; sources: ModelSources }) {
  const told = await askSession({
    agent,
    sources
  });
  if (told !== undefined) {
    return told;
  }

  try {
    return defaultModelOf({
      id: await readConfigured({
        agent,
        sources
      })
    });
  } catch {
    return undefined;
  }
}
