import type { AcpAgentId, AgentBackend, AgentChoice, AgentId, AgentRequest } from "@/shared/src/agent-contract.ts";
import { AgentChoiceKind, isAcpAgentId } from "@/shared/src/agent-contract.ts";
import type { AcpAgents } from "@/shared/src/node/acp/agents/acp-agents.ts";
import { isAcpCliTool } from "@/shared/src/node/cli/cli-acp-table.ts";
import { createAcpCliAgents } from "@/shared/src/node/cli/cli-acp.ts";
import { createCliBackend } from "@/shared/src/node/cli/cli-agent-backend.ts";
import type { CliTool } from "@/shared/src/node/cli/cli-commands.ts";
import { CLI_TOOLS, isCliTool } from "@/shared/src/node/cli/cli-commands.ts";

import { createCachedRead } from "./cached-read.ts";
import { createLocator } from "./program-search.ts";
import { createProgramWatch } from "./program-watch.ts";
import type { ProgramWatch, WantedPrograms } from "./program-watch.ts";

type InstalledClis = ReadonlyMap<CliTool, string>;

/**
 * Fixed: that agent if it is reachable (an API agent always is). Auto: the first installed CLI. Auto never picks an API, web or ACP agent: they send the project's code out or need setup, so they
 * run only when the user names them.
 */
export function chooseAgent({
  choice,
  installed,
  installedAcp = []
}: {
  choice: AgentChoice;
  installed: readonly CliTool[];
  installedAcp?: readonly AcpAgentId[];
}) {
  if (choice.kind === AgentChoiceKind.AUTO) {
    return installed[0];
  }

  const { agent } = choice;
  const isMissing =
    (isAcpAgentId(agent) && !installedAcp.includes(agent)) || (isCliTool(agent) && !installed.includes(agent));
  return isMissing ? undefined : agent;
}

function detectInstalledClis() {
  const locate = createLocator();
  const found = new Map<CliTool, string>();
  for (const tool of CLI_TOOLS) {
    const executable = locate(tool);
    if (executable !== undefined) {
      found.set(tool, executable);
    }
  }
  return found;
}

interface AgentRegistryOptions {
  readonly detect?: () => InstalledClis;
  readonly now?: () => number;
  /** The ACP agents of the shared config; absent where there is no such config. */
  readonly acp?: AcpAgents;
  /** Builds the backend of an API or web agent, which this package does not know. */
  readonly nonCliBackend?: (agent: AgentId) => AgentBackend | undefined;
  /** What says that agents may have come or gone; a test's says nothing, so it opens no watch of real folders. */
  readonly watcher?: (options: { onTouched: () => void }) => ProgramWatch;
  /** Rewrites a request into the model ids the agent's own list names; as asked when absent. */
  readonly asTaken?: (query: { agent: AgentId; request: AgentRequest }) => AgentRequest;
}

/** Which agent CLIs are installed, and the backend that runs each agent. Detection is cached for 30 seconds. */
export function createAgentRegistry({
  detect = detectInstalledClis,
  now = Date.now,
  acp,
  nonCliBackend = () => undefined,
  watcher = createProgramWatch,
  asTaken = ({ request }) => request
}: AgentRegistryOptions = {}) {
  const acpClis = createAcpCliAgents();
  const locations = createCachedRead({
    read: detect,
    now
  });

  /** The installed CLIs in `CLI_TOOLS` order. */
  function installed() {
    return [...locations.get().keys()] satisfies readonly CliTool[];
  }
  /** The installed ACP agents, in config order. */
  function installedAcp() {
    return acp?.installed() ?? ([] satisfies readonly AcpAgentId[]);
  }

  /** Forgets the cached detection. */
  function refresh() {
    locations.forget();
    acp?.refresh();
  }

  /** What a look compares with the one before: the tools and where they are, and the ACP agents as they are listed. */
  function found() {
    return JSON.stringify([[...locations.get()], acp?.servers()]);
  }

  /** Every tool there is, not only those that are here: one that is missing is what an installer brings. */
  function wanted() {
    const { programs = [], files = [] } = acp?.wanted() ?? {};
    return {
      programs: [...CLI_TOOLS, ...programs],
      files
    } satisfies WantedPrograms;
  }

  function rawBackend(agent: AgentId) {
    if (isAcpAgentId(agent)) {
      return acp?.backend(agent);
    }

    if (!isCliTool(agent)) {
      return nonCliBackend(agent);
    }

    if (isAcpCliTool(agent)) {
      return acpClis.backend({
        tool: agent,
        executable: () => locations.get().get(agent)
      });
    }

    return createCliBackend({
      tool: agent,
      executable: () => locations.get().get(agent)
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
    resolve(choice: AgentChoice) {
      const agent = chooseAgent({
        choice,
        installed: installed(),
        installedAcp: installedAcp()
      });
      return (agent === undefined ? undefined : backend(agent)) satisfies AgentBackend | undefined;
    },
    /** Forgets the cached detection, for after the user installs a CLI. */
    refresh,
    /**
     * Follows the agents as they are installed and removed, by whatever means: `onChange` runs when a look finds
     * others than the look before.
     *
     * @param onChange - What runs; what is cached is new by then.
     * @returns `look`, which looks now and resolves once it has, and `stop`.
     */
    watch(onChange: () => void) {
      let last = found();
      let isStopped = false;
      let turn = Promise.resolve();
      const watched = watcher({
        onTouched() {
          void look();
        }
      });

      async function lookOnce() {
        if (isStopped) {
          return;
        }

        // Whoever asked since the last look was told this, which may be of a moment halfway through an update
        const shown = found();
        // What is watched follows from the agents `acp.json` lists now
        acp?.refresh();
        await watched.arm(wanted());

        if (isStopped) {
          return;
        }

        // Only now that it is watched: what comes after this look is told of
        refresh();
        const current = found();
        const isNews = current !== last || current !== shown;
        last = current;

        if (isNews) {
          onChange();
        }
      }

      /** One at a time, so an older look never has the last word. */
      function look() {
        turn = turn.then(lookOnce).catch((error: unknown) => {
          console.warn("The agents were not looked for", error);
        });
        return turn;
      }

      // The registry's PATH was not read yet when the agents were first looked for
      void look();
      return {
        look,
        stop() {
          isStopped = true;
          watched.stop();
        }
      };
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
