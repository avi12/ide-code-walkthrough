import path from "node:path";

// The agent conversations of one project, read from what PADE and the agents recorded about them.
import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import type { SessionId } from "@/shared/src/model.ts";
import { isSamePath } from "@/shared/src/node/pade/detection/paths.ts";
import type { DetectionPorts } from "@/shared/src/node/pade/detection/ports.ts";
import type { AgentStores, EpochMillis, PadeSessionRecord } from "@/shared/src/node/pade/types.ts";
import { epochMillis } from "@/shared/src/node/pade/types.ts";
import { sessionId } from "@/shared/src/walkthrough/model/brands.ts";

import {
  activeOf,
  isClaudeProjectOf,
  ownerOf,
  parseCodexRollout,
  parseCopilotWorkspaceCwd,
  parseModelState
} from "./records.ts";
import { TranscriptOwnerKind } from "./records.ts";

const COPILOT_WORKSPACE = [".copilot", "session-state"] as const;

async function codexRecord({
  ports,
  rollout,
  projectRoot,
  lastActive,
  isCaseInsensitive
}: {
  ports: DetectionPorts;
  rollout: string;
  projectRoot: string;
  lastActive: EpochMillis;
  isCaseInsensitive: boolean;
}) {
  const line = await ports.files.firstLine(rollout);
  const meta = line === undefined ? undefined : parseCodexRollout(line);
  const isResumable =
    meta?.isInteractive === true &&
    isSamePath({
      left: meta.cwd,
      right: projectRoot,
      isCaseInsensitive
    });
  return (
    isResumable
      ? {
          conversationId: meta.sessionId,
          agent: BuiltInAgentId.CODEX,
          lastActive
        }
      : undefined
  ) satisfies PadeSessionRecord | undefined;
}

/** The record of one model-state file, when its transcript belongs to the project. */
async function modelStateRecord({
  ports,
  file,
  projectRoot,
  stores
}: {
  ports: DetectionPorts;
  file: string;
  projectRoot: string;
  stores: AgentStores;
}) {
  const { files } = ports;
  const text = await files.readSmall(file);
  const state = text === undefined ? undefined : parseModelState(text);
  if (state?.transcript === undefined) {
    return undefined;
  }

  const lastActive = epochMillis(Math.max(await files.modifiedAt(file), await files.modifiedAt(state.transcript)));
  const owner = ownerOf({
    transcript: state.transcript,
    stores
  });
  const annotation = activeOf(state);
  switch (owner.kind) {
    case TranscriptOwnerKind.CLAUDE: {
      const id = state.agentSession ?? sessionId(path.win32.parse(file).name);
      const isThisProject = isClaudeProjectOf({
        projectName: owner.projectName,
        projectRoot
      });
      return (
        isThisProject && id !== undefined
          ? {
              conversationId: id,
              agent: BuiltInAgentId.CLAUDE,
              lastActive,
              ...annotation
            }
          : undefined
      ) satisfies PadeSessionRecord | undefined;
    }
    case TranscriptOwnerKind.CODEX: {
      const record = await codexRecord({
        ports,
        rollout: state.transcript,
        projectRoot,
        lastActive,
        isCaseInsensitive: stores.isCaseInsensitive
      });
      return (
        record === undefined
          ? undefined
          : {
              ...record,
              ...annotation
            }
      ) satisfies PadeSessionRecord | undefined;
    }
    case TranscriptOwnerKind.UNKNOWN:
      return undefined;
  }
}

export async function modelStateRecords({
  ports,
  directory,
  projectRoot,
  stores
}: {
  ports: DetectionPorts;
  directory: string;
  projectRoot: string;
  stores: AgentStores;
}) {
  const records: PadeSessionRecord[] = [];
  for (const file of await ports.files.jsonFiles(directory)) {
    const record = await modelStateRecord({
      ports,
      file,
      projectRoot,
      stores
    });
    if (record !== undefined) {
      records.push(record);
    }
  }
  return records;
}

/** Copilot keeps no model-state file; PADE pins its session to PADE's conversation id, so the id finds its folder. */
export async function copilotRecord({
  ports,
  conversation,
  projectRoot
}: {
  ports: DetectionPorts;
  conversation: SessionId;
  projectRoot: string;
}) {
  const { files, environment } = ports;
  const workspace = files.join(environment.home, ...COPILOT_WORKSPACE, conversation, "workspace.yaml");
  const text = await files.readSmall(workspace);
  const cwd = text === undefined ? undefined : parseCopilotWorkspaceCwd(text);
  const isElsewhere =
    cwd === undefined ||
    !isSamePath({
      left: cwd,
      right: projectRoot,
      isCaseInsensitive: environment.isWindows
    });
  if (isElsewhere) {
    return undefined;
  }

  return {
    conversationId: conversation,
    agent: BuiltInAgentId.COPILOT,
    lastActive: await files.modifiedAt(workspace)
  } satisfies PadeSessionRecord | undefined;
}
