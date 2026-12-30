import operatingSystem from "node:os";
import path from "node:path";

import type { AcpAgentId, AgentBackend } from "@/shared/src/agent-contract.ts";
import { acpAgentId } from "@/shared/src/agent-contract.ts";
import type { AcpConfigRead } from "@/shared/src/node/acp/wire/acp-config.ts";
import { acpConfigPath, airAcpConfigPath, readAcpConfig } from "@/shared/src/node/acp/wire/acp-config.ts";
import { createCachedRead } from "@/shared/src/node/agents/cached-read.ts";
import { commandName } from "@/shared/src/node/agents/executable-locator.ts";
import { createLocator, isProgram } from "@/shared/src/node/agents/program-search.ts";
import type { WantedPrograms } from "@/shared/src/node/agents/program-watch.ts";

import { createAcpBackend, createAcpProcessPool } from "./acp-backend.ts";
import { readRegistryAgents, registryFiles } from "./acp-registry.ts";

/** Whether a config command is a path rather than a name to look up. */
function isPath(command: string) {
  return command.includes("/") || command.includes("\\");
}

/**
 * Finds where config commands are: a path as given, or a name looked up on PATH (and the usual install folders). The
 * folders are read once, so one of these serves a whole list of agents.
 */
export function createCommandLocator() {
  const locate = createLocator();
  return (command: string) => {
    if (!isPath(command)) {
      return locate(commandName(command));
    }

    const file = path.resolve(command);
    return isProgram(file) ? file : undefined;
  };
}

/** Where one config command is now. */
export function locateCommand(command: string) {
  return createCommandLocator()(command);
}

/** The files that list agents, for what reads them and what watches them alike. */
function agentListFiles() {
  const roaming = process.env["APPDATA"];
  return {
    own: acpConfigPath(operatingSystem.homedir()),
    air: roaming === undefined ? undefined : airAcpConfigPath(roaming),
    fromRegistry: registryFiles(process.env)
  };
}

/** Every agent this machine knows of: `acp.json`, Air's own, then the registry installs; the first of a name wins. */
export function readKnownAgents() {
  const files = agentListFiles();
  const own = readAcpConfig(files.own);
  const air = files.air === undefined ? undefined : readAcpConfig(files.air);
  const every = [...own.servers, ...(air?.servers ?? []), ...readRegistryAgents(files.fromRegistry)];
  return {
    servers: every.filter((server, index) => every.findIndex(other => other.name === server.name) === index),
    problem: own.problem ?? air?.problem
  } satisfies AcpConfigRead;
}

/** The ACP agents of `~/.jetbrains/acp.json` that can run here, and the processes that run them. */
export function createAcpAgents({
  read = readKnownAgents,
  commandLocator = createCommandLocator,
  now = Date.now
}: {
  read?: () => AcpConfigRead;
  /** Makes what finds commands, anew for each look. */
  commandLocator?: () => (command: string) => string | undefined;
  now?: () => number;
} = {}) {
  const pool = createAcpProcessPool();
  const config = createCachedRead({
    read,
    now
  });
  const located = createCachedRead({
    read() {
      const locate = commandLocator();
      return config.get().servers.filter(server => locate(server.command) !== undefined);
    },
    now
  });

  return {
    /** The agents whose command resolves, in file order. */
    installed: () => located.get().map(server => acpAgentId(server.name)) satisfies readonly AcpAgentId[],
    /** The same agents with how each is started. */
    servers: located.get,
    /** What to watch to know that another look may find others: the files that list agents, and their commands. */
    wanted() {
      const commands = config.get().servers.map(server => server.command);
      const { own, air, fromRegistry } = agentListFiles();
      const lists = [own, air, fromRegistry?.installed, fromRegistry?.registry];
      return {
        programs: commands.filter(command => !isPath(command)).map(command => commandName(command)),
        files: [
          ...lists.filter(file => file !== undefined),
          ...commands.filter(command => isPath(command)).map(command => path.resolve(command))
        ]
      } satisfies WantedPrograms;
    },
    /** Why the config file could not be used, for a message; undefined when it is fine or absent. */
    problem: () => config.get().problem,
    backend(agent: AcpAgentId) {
      function find() {
        return config.get().servers.find(server => acpAgentId(server.name) === agent);
      }
      return createAcpBackend({
        agent,
        server: find,
        executable() {
          const server = find();
          return server === undefined ? undefined : commandLocator()(server.command);
        },
        pool
      }) satisfies AgentBackend;
    },
    /** Forgets the cached file and lookups, for when the picker is refreshed. */
    refresh() {
      config.forget();
      located.forget();
    },
    /** Ends every agent process: for when the window closes. */
    dispose: pool.dispose
  };
}

/** The ACP agents made by `createAcpAgents`. */
export type AcpAgents = ReturnType<typeof createAcpAgents>;
