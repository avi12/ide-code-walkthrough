// Parsing of the files PADE and the agents leave on disk. Pure: callers read the files.
import { z } from "zod";

import { BUILT_IN_AGENT_IDS } from "@/shared/src/agent-contract.ts";
import { effortById } from "@/shared/src/agent/models/efforts.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import type { SessionId } from "@/shared/src/model.ts";
import { claudeProjectName, comparablePath } from "@/shared/src/node/pade/detection/paths.ts";
import type { ActiveModel, AgentStores } from "@/shared/src/node/pade/types.ts";
import { lenientObject, optionalNonBlankSchema } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { modelId, sessionId } from "@/shared/src/walkthrough/model/brands.ts";

/** What PADE's hook sink recorded about one agent session; the fields the editor reads. */
export interface PadeModelState {
  readonly transcript: string | undefined;
  readonly agentSession: SessionId | undefined;
  readonly active?: ActiveModel;
}

export const TranscriptOwnerKind = {
  CLAUDE: "claude",
  CODEX: "codex",
  UNKNOWN: "unknown"
} as const;

/** Which agent's store a transcript path lies in, and for Claude the project folder it sits under. */
export type TranscriptOwner =
  | {
      readonly kind: typeof TranscriptOwnerKind.CLAUDE;
      readonly projectName: string;
    }
  | { readonly kind: typeof TranscriptOwnerKind.CODEX }
  | { readonly kind: typeof TranscriptOwnerKind.UNKNOWN };

/** The `session_meta` first line of a Codex rollout. A `codex exec` oneshot is not interactive and never resumed. */
export interface CodexRollout {
  readonly sessionId: SessionId;
  readonly cwd: string;
  readonly isInteractive: boolean;
}

const EXEC_SOURCE = "exec";
const COPILOT_CWD_KEY = "cwd:";
const YAML_QUOTES = new Set(['"', "'"]);

const modelStateSchema = z.object({
  model: optionalNonBlankSchema,
  effort: optionalNonBlankSchema,
  transcript: optionalNonBlankSchema,
  agentSession: optionalNonBlankSchema
});

const rolloutSchema = z.object({
  payload: lenientObject({
    id: optionalNonBlankSchema,
    session_id: optionalNonBlankSchema,
    cwd: optionalNonBlankSchema,
    source: optionalNonBlankSchema
  })
});

/** The agent with this wire id, or undefined for one PADE knows and the extension does not. */
export function agentIdOf(text: string | undefined) {
  return BUILT_IN_AGENT_IDS.find(candidate => candidate === text);
}

/** A source's active model, to spread into what is built from it: no key at all when PADE wrote none. */
export function activeOf(source: { readonly active?: ActiveModel } | undefined) {
  return source?.active === undefined ? {} : { active: source.active };
}

export function parseModelState(text: string) {
  const json = modelStateSchema.safeParse(parseJson(text)).data;
  if (json === undefined) {
    return undefined;
  }

  const model = modelId(json.model);
  const effort = effortById(json.effort);
  const isModelKnown = model !== undefined || effort !== undefined;
  return {
    ...(isModelKnown && {
      active: {
        model,
        effort
      }
    }),
    transcript: json.transcript,
    agentSession: sessionId(json.agentSession)
  } satisfies PadeModelState | undefined;
}

export function ownerOf({ transcript, stores }: { transcript: string; stores: AgentStores }) {
  const path = comparablePath({
    path: transcript,
    isCaseInsensitive: stores.isCaseInsensitive
  });
  const claudeRoot = `${comparablePath({
    path: stores.claudeProjects,
    isCaseInsensitive: stores.isCaseInsensitive
  })}/`;
  const codexRoot = `${comparablePath({
    path: stores.codexSessions,
    isCaseInsensitive: stores.isCaseInsensitive
  })}/`;
  if (path.startsWith(codexRoot)) {
    return { kind: TranscriptOwnerKind.CODEX } satisfies TranscriptOwner;
  }

  if (!path.startsWith(claudeRoot)) {
    return { kind: TranscriptOwnerKind.UNKNOWN } satisfies TranscriptOwner;
  }

  const rest = path.slice(claudeRoot.length);
  const projectName = rest.split("/")[0] ?? "";
  const isProjectFile = rest.includes("/") && projectName !== "";
  return (
    isProjectFile
      ? {
          kind: TranscriptOwnerKind.CLAUDE,
          projectName
        }
      : { kind: TranscriptOwnerKind.UNKNOWN }
  ) satisfies TranscriptOwner;
}

/** Whether a Claude project folder name (as `ownerOf` read it, maybe lowercased) is `projectRoot`'s. */
export function isClaudeProjectOf({ projectName, projectRoot }: { projectName: string; projectRoot: string }) {
  return claudeProjectName(projectRoot).toLowerCase() === projectName.toLowerCase();
}

export function parseCodexRollout(firstLine: string) {
  const payload = rolloutSchema.safeParse(parseJson(firstLine)).data?.payload;
  if (payload === undefined) {
    return undefined;
  }

  const id = sessionId(payload.id ?? payload.session_id);
  const { cwd } = payload;
  if (id === undefined || cwd === undefined) {
    return undefined;
  }

  return {
    sessionId: id,
    cwd,
    isInteractive: payload.source !== EXEC_SOURCE
  } satisfies CodexRollout | undefined;
}

function stripQuotes(text: string) {
  let start = 0;
  let end = text.length;
  while (start < end && YAML_QUOTES.has(text.charAt(start))) {
    start += 1;
  }
  while (end > start && YAML_QUOTES.has(text.charAt(end - 1))) {
    end -= 1;
  }
  return text.slice(start, end);
}

/** The `cwd:` of a Copilot `session-state/<id>/workspace.yaml`. */
export function parseCopilotWorkspaceCwd(yaml: string) {
  const line = yaml.split(/\r?\n/).find(candidate => candidate.startsWith(COPILOT_CWD_KEY));
  const cwd = line === undefined ? "" : stripQuotes(line.slice(COPILOT_CWD_KEY.length).trim());
  return cwd === "" ? undefined : cwd;
}
