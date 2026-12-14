import operatingSystem from "node:os";
import path from "node:path";

import type { AcpAgentId, AgentBackend } from "@/shared/src/agent-contract.ts";
import { acpAgentId } from "@/shared/src/agent-contract.ts";
import type { AcpConfigRead } from "@/shared/src/node/acp/wire/acp-config.ts";
import { acpConfigPath, airAcpConfigPath, readAcpConfig } from "@/shared/src/node/acp/wire/acp-config.ts";
import { CACHE_LIFETIME_MS, fileSystemProbe, searchEnvironment } from "@/shared/src/node/agents/agent-registry.ts";
import { findExecutable } from "@/shared/src/node/agents/executable-locator.ts";

import { createAcpBackend, createAcpProcessPool } from "./acp-backend.ts";
import { readRegistryAgents } from "./acp-registry.ts";

const SHIM_EXTENSION = /\.(exe|cmd|bat|ps1)$/i;

/** Where a config command is: a path as given, or a name looked up on PATH (and the usual install folders). */
export function locateCommand(command: string) {
  const environment = searchEnvironment({});
  const probe = fileSystemProbe(environment.isWindows);
  const isPath = command.includes("/") || command.includes("\\");
  if (isPath) {
    const file = path.resolve(command);
    return probe.isFile(file) ? file : undefined;
  }

  return findExecutable({
    name: command.replace(SHIM_EXTENSION, ""),
    environment,
    probe
  });
}

export interface AcpAgentsOptions {
  readonly read?: () => AcpConfigRead;
  readonly locate?: (command: string) => string | undefined;
  readonly now?: () => number;
}

/** Every agent this machine knows of: `acp.json`, Air's own, then the registry installs; the first of a name wins. */
export function readKnownAgents() {
  const own = readAcpConfig(acpConfigPath(operatingSystem.homedir()));
  const roaming = process.env["APPDATA"];
  const air = roaming === undefined ? undefined : readAcpConfig(airAcpConfigPath(roaming));
  const every = [...own.servers, ...(air?.servers ?? []), ...readRegistryAgents(process.env)];
  return {
    servers: every.filter((server, index) => every.findIndex(other => other.name === server.name) === index),
    problem: own.problem ?? air?.problem
  } satisfies AcpConfigRead;
}

/** The ACP agents of `~/.jetbrains/acp.json` that can run here, and the processes that run them. */
export function createAcpAgents({
  read = readKnownAgents,
  locate = locateCommand,
  now = Date.now
}: AcpAgentsOptions = {}) {
  const pool = createAcpProcessPool();
  let cached: AcpConfigRead = {
    servers: [],
    problem: undefined
  };
  let cachedAt: number | undefined;

  function config() {
    const nowMs = now();
    const isFresh = cachedAt !== undefined && nowMs - cachedAt < CACHE_LIFETIME_MS;
    if (isFresh) {
      return cached;
    }

    cached = read();
    cachedAt = nowMs;
    return cached;
  }

  return {
    /** The agents whose command resolves, in file order. */
    installed: () =>
      config()
        .servers.filter(server => locate(server.command) !== undefined)
        .map(server => acpAgentId(server.name)) satisfies readonly AcpAgentId[],
    /** Why the config file could not be used, for a message; undefined when it is fine or absent. */
    problem: () => config().problem,
    backend(agent: AcpAgentId) {
      function find() {
        return config().servers.find(server => acpAgentId(server.name) === agent);
      }
      return createAcpBackend({
        agent,
        server: find,
        executable() {
          const server = find();
          return server === undefined ? undefined : locate(server.command);
        },
        pool
      }) satisfies AgentBackend;
    },
    /** Forgets the cached file and lookups, for when the picker is refreshed. */
    refresh() {
      cachedAt = undefined;
    },
    /** Ends every agent process: for when the window closes. */
    dispose() {
      pool.dispose();
    }
  };
}

/** The ACP agents made by `createAcpAgents`. */
export type AcpAgents = ReturnType<typeof createAcpAgents>;
