import type { AgentStores } from "@/shared/src/node/pade/types.ts";
import { LaunchEvidence } from "@/shared/src/node/pade/types.ts";
// What the editor's environment says: where PADE and the agents keep their files, and whether PADE started it.
import { nonBlank } from "@/shared/src/text.ts";
import { sessionId } from "@/shared/src/walkthrough/model/brands.ts";

import { comparablePath } from "./paths.ts";
import type { DetectionPorts } from "./ports.ts";

const CONVERSATION_VARIABLE = "PADE_CONVERSATION_ID";
const WEBVIEW_FOLDER_VARIABLE = "WEBVIEW2_USER_DATA_FOLDER";
const LOCAL_APP_DATA_VARIABLE = "LOCALAPPDATA";
const CLAUDE_CONFIG_VARIABLE = "CLAUDE_CONFIG_DIR";
const CODEX_HOME_VARIABLE = "CODEX_HOME";
const WEBVIEW_FOLDER = "webview2";

/** The PADE conversation whose terminal the editor was started from. */
export function environmentConversationId({ environment }: DetectionPorts) {
  return sessionId(nonBlank(environment.variables[CONVERSATION_VARIABLE]));
}

/** Where PADE keeps its files; unknown on a Windows machine without a local app data folder. */
export function dataDirectory({ files, environment }: Pick<DetectionPorts, "files" | "environment">) {
  const { variables, home, isWindows } = environment;
  if (!isWindows) {
    return files.join(home, ".pade");
  }

  const localAppData = variables[LOCAL_APP_DATA_VARIABLE];
  return localAppData === undefined ? undefined : files.join(localAppData, "pade");
}

/** The folders Claude Code and Codex keep their own files in. */
export function agentHomes({
  variables,
  home,
  join
}: {
  variables: Readonly<Record<string, string | undefined>>;
  home: string;
  join: (base: string, child: string) => string;
}) {
  return {
    claude: nonBlank(variables[CLAUDE_CONFIG_VARIABLE]) ?? join(home, ".claude"),
    codex: nonBlank(variables[CODEX_HOME_VARIABLE]) ?? join(home, ".codex")
  };
}

export function agentStores({ files, environment }: DetectionPorts) {
  const { variables, home, isWindows } = environment;
  const { claude, codex } = agentHomes({
    variables,
    home,
    join: (base, child) => files.join(base, child)
  });
  return {
    claudeProjects: files.join(claude, "projects"),
    codexSessions: files.join(codex, "sessions"),
    isCaseInsensitive: isWindows
  } satisfies AgentStores;
}

function isPadeWebview({ ports, data }: { ports: DetectionPorts; data: string }) {
  const { files, environment } = ports;
  const webview = nonBlank(environment.variables[WEBVIEW_FOLDER_VARIABLE]);
  if (webview === undefined) {
    return false;
  }

  function comparable(path: string) {
    return comparablePath({
      path,
      isCaseInsensitive: environment.isWindows
    });
  }
  return comparable(webview).startsWith(`${comparable(files.join(data, WEBVIEW_FOLDER))}/`);
}

/** What says this editor process itself was started by PADE. */
export function launchEvidence({ ports, data }: { ports: DetectionPorts; data: string | undefined }) {
  const evidence = new Set<LaunchEvidence>();
  if (environmentConversationId(ports) !== undefined) {
    evidence.add(LaunchEvidence.AGENT_TERMINAL_ENVIRONMENT);
  }

  const isInPadeWebview =
    data !== undefined &&
    isPadeWebview({
      ports,
      data
    });
  if (isInPadeWebview) {
    evidence.add(LaunchEvidence.PADE_APP_ENVIRONMENT);
  }

  if (ports.processes.hasPadeAncestor()) {
    evidence.add(LaunchEvidence.PADE_ANCESTOR);
  }

  return evidence;
}
