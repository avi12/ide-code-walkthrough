import { accessSync, constants, readdirSync, statSync } from "node:fs";
import operatingSystem from "node:os";
import path from "node:path";

import type { AgentBackend, AgentChoice, AgentId } from "@/shared/src/agent-contract.ts";

import { createCliBackend } from "./cli-agent-backend.ts";
import type { CliTool } from "./cli-commands.ts";
import { CLI_TOOLS, executableName, isCliTool } from "./cli-commands.ts";
import type { FileProbe, SearchEnvironment } from "./executable-locator.ts";
import { extraDirectories, findExecutable, packageRoots } from "./executable-locator.ts";

export const CACHE_LIFETIME_MS = 30_000;

export type InstalledClis = ReadonlyMap<CliTool, string>;

/**
 * Fixed: that agent if it is reachable (an API agent always is). Auto: `preferred` if installed, else the first
 * installed CLI. Auto never picks an API or web agent: they send the project's code out or need setup, so they
 * run only when the user names them.
 */
export function chooseAgent({
  choice,
  preferred,
  installed
}: {
  choice: AgentChoice;
  preferred: AgentId | undefined;
  installed: readonly CliTool[];
}) {
  switch (choice.kind) {
    case "fixed": {
      const agent = choice.agent;
      const isAvailable = !isCliTool(agent) || installed.includes(agent);
      return (isAvailable ? agent : undefined) satisfies AgentId | undefined;
    }
    case "auto": {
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
  isWindows = process.platform === "win32"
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
export function fileSystemProbe(isWindows: boolean = process.platform === "win32") {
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
  readonly nonCliBackend?: (agent: AgentId) => AgentBackend | undefined;
}

/** Which agent CLIs are installed, and the backend that runs each agent. Detection is cached for 30 seconds. */
export class AgentRegistry {
  private readonly detect: () => InstalledClis;
  private readonly now: () => number;
  private readonly nonCliBackend: (agent: AgentId) => AgentBackend | undefined;
  private cached: InstalledClis = new Map();
  private cachedAt: number | undefined;

  constructor(options: AgentRegistryOptions = {}) {
    this.detect = options.detect ?? detectInstalledClis;
    this.now = options.now ?? Date.now;
    this.nonCliBackend = options.nonCliBackend ?? (() => undefined);
  }

  /** The installed CLIs in `CLI_TOOLS` order. */
  installed() {
    return [...this.locations().keys()] satisfies readonly CliTool[];
  }

  backend(agent: AgentId) {
    if (!isCliTool(agent)) {
      return this.nonCliBackend(agent);
    }

    return createCliBackend({
      tool: agent,
      executable: () => this.locations().get(agent)
    });
  }

  resolve({ choice, preferred }: { choice: AgentChoice; preferred: AgentId | undefined }) {
    const agent = chooseAgent({
      choice,
      preferred,
      installed: this.installed()
    });
    return (agent === undefined ? undefined : this.backend(agent)) satisfies AgentBackend | undefined;
  }

  /** Forgets the cached detection, for after the user installs a CLI. */
  refresh() {
    this.cachedAt = undefined;
  }

  private locations() {
    const now = this.now();
    const isFresh = this.cachedAt !== undefined && now - this.cachedAt < CACHE_LIFETIME_MS;
    if (isFresh) {
      return this.cached;
    }

    this.cached = this.detect();
    this.cachedAt = now;
    return this.cached;
  }
}
