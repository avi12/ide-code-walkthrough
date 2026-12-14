import { accessSync, constants, readdirSync, statSync } from "node:fs";
import operatingSystem from "node:os";
import path from "node:path";

import type { AcpAgentId, AgentBackend, AgentChoice, AgentId, AgentRequest } from "@/shared/src/agent-contract.ts";
import { isAcpAgentId } from "@/shared/src/agent-contract.ts";
import { AgentChoiceKind } from "@/shared/src/agent-contract.ts";
import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import type { AcpAgents } from "@/shared/src/node/acp/agents/acp-agents.ts";
import { isAcpCliTool } from "@/shared/src/node/cli/cli-acp-table.ts";
import { createAcpCliAgents } from "@/shared/src/node/cli/cli-acp.ts";
import { createCliBackend } from "@/shared/src/node/cli/cli-agent-backend.ts";
import type { CliTool } from "@/shared/src/node/cli/cli-commands.ts";
import { CLI_TOOLS, executableName, isCliTool } from "@/shared/src/node/cli/cli-commands.ts";

import type { FileProbe, SearchEnvironment } from "./executable-locator.ts";
import { extraDirectories, findExecutable, packageRoots } from "./executable-locator.ts";

export const CACHE_LIFETIME_MS = 30_000;

export type InstalledClis = ReadonlyMap<CliTool, string>;

/**
 * Fixed: that agent if it is reachable (an API agent always is). Auto: `preferred` if installed, else the first
 * installed CLI. Auto never picks an API, web or ACP agent: they send the project's code out or need setup, so they
 * run only when the user names them.
 */
export function chooseAgent({
  choice,
  preferred,
  installed,
  installedAcp = []
}: {
  choice: AgentChoice;
  preferred: AgentId | undefined;
  installed: readonly CliTool[];
  installedAcp?: readonly AcpAgentId[];
}) {
  switch (choice.kind) {
    case AgentChoiceKind.FIXED: {
      const agent = choice.agent;
      if (isAcpAgentId(agent)) {
        return (installedAcp.includes(agent) ? agent : undefined) satisfies AgentId | undefined;
      }

      const isAvailable = !isCliTool(agent) || installed.includes(agent);
      return (isAvailable ? agent : undefined) satisfies AgentId | undefined;
    }
    case AgentChoiceKind.AUTO: {
      const isPreferredInstalled = preferred !== undefined && isCliTool(preferred) && installed.includes(preferred);
      return (isPreferredInstalled ? preferred : installed[0]) satisfies AgentId | undefined;
    }
  }
}

function isRegularFile(file: string) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

function subdirectories(root: string) {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => path.join(root, entry.name));
  } catch {
    return [] satisfies readonly string[];
  }
}

export function searchEnvironment({
  environment = process.env,
  isWindows = process.platform === NodePlatform.WINDOWS
}: {
  environment?: NodeJS.ProcessEnv;
  isWindows?: boolean;
}) {
  function variable(name: string) {
    return environment[name];
  }
  const pathEntries = (variable("PATH") ?? "")
    .split(path.delimiter)
    .map(entry => entry.trim().replace(/^"|"$/g, ""))
    .filter(entry => entry.length > 0);
  const extra = extraDirectories({
    home: operatingSystem.homedir(),
    environmentVariable: variable,
    isWindows
  });
  return {
    isWindows,
    directories: [...new Set([...pathEntries, ...extra])],
    packageRoots: packageRoots({
      environmentVariable: variable,
      isWindows
    })
  } satisfies SearchEnvironment;
}

/** Probes the real file system; on POSIX a file also has to be executable. */
export function fileSystemProbe(isWindows: boolean = process.platform === NodePlatform.WINDOWS) {
  return {
    isFile(file) {
      if (!isRegularFile(file)) {
        return false;
      }

      if (isWindows) {
        return true;
      }

      try {
        accessSync(file, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    },
    children: subdirectories
  } satisfies FileProbe;
}

export function detectInstalledClis() {
  const environment = searchEnvironment({});
  const probe = fileSystemProbe(environment.isWindows);
  const found = new Map<CliTool, string>();
  for (const tool of CLI_TOOLS) {
    const executable = findExecutable({
      name: executableName(tool),
      environment,
      probe
    });
    if (executable !== undefined) {
      found.set(tool, executable);
    }
  }
  return found;
}

export interface AgentRegistryOptions {
  readonly detect?: () => InstalledClis;
  readonly now?: () => number;
  /** Builds the backend of an API or web agent, which this package does not know. */
  /** The ACP agents of the shared config; absent where there is no such config. */
  readonly acp?: AcpAgents;
  readonly nonCliBackend?: (agent: AgentId) => AgentBackend | undefined;
  /** Rewrites a request into the model ids the agent's own list names; as asked when absent. */
  readonly asTaken?: (query: { agent: AgentId; request: AgentRequest }) => AgentRequest;
}

/** Which agent CLIs are installed, and the backend that runs each agent. Detection is cached for 30 seconds. */
export function createAgentRegistry({
  detect = detectInstalledClis,
  now = Date.now,
  acp,
  nonCliBackend = () => undefined,
  asTaken = ({ request }) => request
}: AgentRegistryOptions = {}) {
  const acpClis = createAcpCliAgents();
  let cached: InstalledClis = new Map();
  let cachedAt: number | undefined;

  function locations() {
    const nowMs = now();
    const isFresh = cachedAt !== undefined && nowMs - cachedAt < CACHE_LIFETIME_MS;
    if (isFresh) {
      return cached;
    }

    cached = detect();
    cachedAt = nowMs;
    return cached;
  }

  /** The installed CLIs in `CLI_TOOLS` order. */
  function installed() {
    return [...locations().keys()] satisfies readonly CliTool[];
  }
  /** The installed ACP agents, in config order. */
  function installedAcp() {
    return acp?.installed() ?? ([] satisfies readonly AcpAgentId[]);
  }

  function rawBackend(agent: AgentId) {
    if (isAcpAgentId(agent)) {
      return acp?.backend(agent);
    }

    if (!isCliTool(agent)) {
      return nonCliBackend(agent);
    }

    const tool = agent;
    function executable() {
      return locations().get(tool);
    }

    if (isAcpCliTool(agent)) {
      return acpClis.backend({
        tool: agent,
        executable
      });
    }

    return createCliBackend({
      tool: agent,
      executable
    });
  }

  /** The backend of `agent`, sent each model and effort as the agent's own list names them. */
  function backend(agent: AgentId) {
    const raw = rawBackend(agent);
    if (raw === undefined) {
      return undefined;
    }

    return {
      agent: raw.agent,
      start: ({ request, onEvent }) =>
        raw.start({
          request: asTaken({
            agent,
            request
          }),
          onEvent
        })
    } satisfies AgentBackend;
  }

  return {
    installed,
    installedAcp,
    backend,
    resolve({ choice, preferred }: { choice: AgentChoice; preferred: AgentId | undefined }) {
      const agent = chooseAgent({
        choice,
        preferred,
        installed: installed(),
        installedAcp: installedAcp()
      });
      return (agent === undefined ? undefined : backend(agent)) satisfies AgentBackend | undefined;
    },
    /** Forgets the cached detection, for after the user installs a CLI. */
    refresh() {
      cachedAt = undefined;
      acp?.refresh();
    },
    /** Ends every ACP agent process. */
    dispose() {
      acp?.dispose();
      acpClis.dispose();
    }
  };
}

/** The agent registry made by `createAgentRegistry`. */
export type AgentRegistry = ReturnType<typeof createAgentRegistry>;
