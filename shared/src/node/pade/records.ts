// Parsing of the files PADE and the agents leave on disk. Pure: callers read the files.
import { AGENT_IDS } from "@/shared/src/agent-contract.ts";
import type { AgentId } from "@/shared/src/agent-contract.ts";
import { parseJson } from "@/shared/src/agent/json.ts";
import type { SessionId } from "@/shared/src/model.ts";
import { sessionId } from "@/shared/src/walkthrough/brands.ts";

import { claudeProjectName, comparablePath } from "./paths.ts";
import type { AgentStores } from "./types.ts";

/** What PADE's hook sink recorded about one agent session; only the fields that locate the conversation. */
export interface PadeModelState {
  readonly transcript: string | undefined;
  readonly agentSession: SessionId | undefined;
}

/** Which agent's store a transcript path lies in, and for Claude the project folder it sits under. */
export type TranscriptOwner =
  | {
      readonly kind: "claude";
      readonly projectName: string;
    }
  | { readonly kind: "codex" }
  | { readonly kind: "unknown" };

/** The `session_meta` first line of a Codex rollout. A `codex exec` oneshot is not interactive and never resumed. */
export interface CodexRollout {
  readonly sessionId: SessionId;
  readonly cwd: string;
  readonly isInteractive: boolean;
}

export type PadeJsonObject = Readonly<Record<string, unknown>>;

const EXEC_SOURCE = "exec";
const COPILOT_CWD_KEY = "cwd:";
const YAML_QUOTES = new Set(['"', "'"]);

export const asObject = (value: unknown): PadeJsonObject | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as PadeJsonObject) : undefined;

export const parseObject = (text: string): PadeJsonObject | undefined => asObject(parseJson(text));

export const stringField = (json: PadeJsonObject, key: string): string | undefined => {
  const value = json[key];
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
};

export const integerField = (json: PadeJsonObject, key: string): number | undefined => {
  const value = json[key];
  return typeof value === "number" && Number.isSafeInteger(value) ? value : undefined;
};

/** The agent with this wire id, or undefined for one PADE knows and the extension does not. */
export const agentIdOf = (text: string | undefined): AgentId | undefined =>
  AGENT_IDS.find(candidate => candidate === text);

export const parseModelState = (text: string): PadeModelState | undefined => {
  const json = parseObject(text);
  if (json === undefined) {
    return undefined;
  }

  return {
    transcript: stringField(json, "transcript"),
    agentSession: sessionId(stringField(json, "agentSession"))
  };
};

export const ownerOf = (transcript: string, stores: AgentStores): TranscriptOwner => {
  const path = comparablePath(transcript, stores.isCaseInsensitive);
  const claudeRoot = `${comparablePath(stores.claudeProjects, stores.isCaseInsensitive)}/`;
  const codexRoot = `${comparablePath(stores.codexSessions, stores.isCaseInsensitive)}/`;
  if (path.startsWith(codexRoot)) {
    return { kind: "codex" };
  }

  if (!path.startsWith(claudeRoot)) {
    return { kind: "unknown" };
  }

  const rest = path.slice(claudeRoot.length);
  const projectName = rest.split("/")[0] ?? "";
  const isProjectFile = rest.includes("/") && projectName !== "";
  return isProjectFile
    ? {
        kind: "claude",
        projectName
      }
    : { kind: "unknown" };
};

/** Whether a Claude project folder name (as `ownerOf` read it, maybe lowercased) is `projectRoot`'s. */
export const isClaudeProjectOf = (projectName: string, projectRoot: string): boolean =>
  claudeProjectName(projectRoot).toLowerCase() === projectName.toLowerCase();

export const parseCodexRollout = (firstLine: string): CodexRollout | undefined => {
  const payload = asObject(parseObject(firstLine)?.["payload"]);
  if (payload === undefined) {
    return undefined;
  }

  const id = sessionId(stringField(payload, "id") ?? stringField(payload, "session_id"));
  const cwd = stringField(payload, "cwd");
  if (id === undefined || cwd === undefined) {
    return undefined;
  }

  return {
    sessionId: id,
    cwd,
    isInteractive: stringField(payload, "source") !== EXEC_SOURCE
  };
};

const stripQuotes = (text: string): string => {
  let start = 0;
  let end = text.length;
  while (start < end && YAML_QUOTES.has(text.charAt(start))) {
    start += 1;
  }
  while (end > start && YAML_QUOTES.has(text.charAt(end - 1))) {
    end -= 1;
  }
  return text.slice(start, end);
};

/** The `cwd:` of a Copilot `session-state/<id>/workspace.yaml`. */
export const parseCopilotWorkspaceCwd = (yaml: string): string | undefined => {
  const line = yaml.split(/\r?\n/).find(candidate => candidate.startsWith(COPILOT_CWD_KEY));
  const cwd = line === undefined ? "" : stripQuotes(line.slice(COPILOT_CWD_KEY.length).trim());
  return cwd === "" ? undefined : cwd;
};
