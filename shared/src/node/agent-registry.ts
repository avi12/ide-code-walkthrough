import { accessSync, constants, readdirSync, statSync } from "node:fs";
import os from "node:os";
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
export const chooseAgent = (
  choice: AgentChoice,
  preferred: AgentId | undefined,
  installed: readonly CliTool[]
): AgentId | undefined => {
  switch (choice.kind) {
    case "fixed": {
      const agent = choice.agent;
      return !isCliTool(agent) || installed.includes(agent) ? agent : undefined;
    }
    case "auto": {
      const isPreferredInstalled = preferred !== undefined && isCliTool(preferred) && installed.includes(preferred);
      return isPreferredInstalled ? preferred : installed[0];
    }
  }
};

const isRegularFile = (file: string): boolean => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

const subdirectories = (root: string): readonly string[] => {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(root, entry.name));
  } catch {
    return [];
  }
};

export const searchEnvironment = (
  environment: NodeJS.ProcessEnv = process.env,
  isWindows: boolean = process.platform === "win32"
): SearchEnvironment => {
  const variable = (name: string): string | undefined => environment[name];
  const pathEntries = (variable("PATH") ?? "")
    .split(path.delimiter)
    .map((entry) => entry.trim().replace(/^"|"$/g, ""))
    .filter((entry) => entry.length > 0);
  const extra = extraDirectories(os.homedir(), variable, isWindows);
  return {
    isWindows,
    directories: [...new Set([...pathEntries, ...extra])],
    packageRoots: packageRoots(variable, isWindows)
  };
};

/** Probes the real file system; on POSIX a file also has to be executable. */
export const fileSystemProbe = (isWindows: boolean = process.platform === "win32"): FileProbe => ({
  isFile: (file) => {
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
});

export const detectInstalledClis = (): InstalledClis => {
  const environment = searchEnvironment();
  const probe = fileSystemProbe(environment.isWindows);
  const found = new Map<CliTool, string>();
  for (const tool of CLI_TOOLS) {
    const executable = findExecutable(executableName(tool), environment, probe);
    if (executable !== undefined) {
      found.set(tool, executable);
    }
  }
  return found;
};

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
  installed(): readonly CliTool[] {
    return [...this.locations().keys()];
  }

  backend(agent: AgentId): AgentBackend | undefined {
    if (!isCliTool(agent)) {
      return this.nonCliBackend(agent);
    }
    return createCliBackend(agent, () => this.locations().get(agent));
  }

  resolve(choice: AgentChoice, preferred: AgentId | undefined): AgentBackend | undefined {
    const agent = chooseAgent(choice, preferred, this.installed());
    return agent === undefined ? undefined : this.backend(agent);
  }

  /** Forgets the cached detection, for after the user installs a CLI. */
  refresh(): void {
    this.cachedAt = undefined;
  }

  private locations(): InstalledClis {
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
