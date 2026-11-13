// Gathers what detection looks at (PADE's discovery files, the editor's environment and ancestry, PADE's per-session
// records) through ports, so the gathering is tested with fakes; `decideLink` turns the facts into the one link.
import type { SessionId } from "@/shared/src/model.ts";
import { sessionId } from "@/shared/src/walkthrough/brands.ts";

import { isBridgeEndpoint, parseBridgeFile } from "./bridge-protocol.ts";
import { decideLink } from "./link-decision.ts";
import { comparablePath, isSamePath } from "./paths.ts";
import { isClaudeProjectOf, ownerOf, parseCodexRollout, parseCopilotWorkspaceCwd, parseModelState } from "./records.ts";
import type {
  AgentStores,
  BridgeCandidate,
  DetectionFacts,
  EpochMillis,
  LaunchEvidence,
  PadeLink,
  PadeSessionRecord
} from "./types.ts";
import { epochMillis } from "./types.ts";

/** Bounded, failure-tolerant reads of the small files PADE and the agents leave: an unreadable file is just absent. */
export interface PadeFileSystem {
  jsonFiles(directory: string): Promise<readonly string[]>;
  readSmall(file: string): Promise<string | undefined>;
  firstLine(file: string): Promise<string | undefined>;
  modifiedAt(file: string): Promise<EpochMillis>;
  join(...parts: readonly string[]): string;
}

export interface PadeProcessView {
  isPadeRunning(): boolean;
  isPadeAlive(pid: number): boolean;
  hasPadeAncestor(): boolean;
}

export interface DetectionEnvironment {
  readonly variables: Readonly<Record<string, string | undefined>>;
  readonly home: string;
  readonly isWindows: boolean;
  readonly now: () => EpochMillis;
}

const CONVERSATION_VARIABLE = "PADE_CONVERSATION_ID";
const WEBVIEW_FOLDER_VARIABLE = "WEBVIEW2_USER_DATA_FOLDER";
const LOCAL_APP_DATA_VARIABLE = "LOCALAPPDATA";
const CLAUDE_CONFIG_VARIABLE = "CLAUDE_CONFIG_DIR";
const CODEX_HOME_VARIABLE = "CODEX_HOME";
const BRIDGE_FOLDER = "ide-bridge";
const MODEL_STATE_FOLDER = "agent-model";
const WEBVIEW_FOLDER = "webview2";
const COPILOT_WORKSPACE = [".copilot", "session-state"] as const;

const nonBlank = (text: string | undefined): string | undefined =>
  text === undefined || text.trim() === "" ? undefined : text;

const fileStem = (file: string): string => {
  const name = file.slice(Math.max(file.lastIndexOf("\\"), file.lastIndexOf("/")) + 1);
  return name.endsWith(".json") ? name.slice(0, -".json".length) : name;
};

export class PadeDetector {
  readonly #files: PadeFileSystem;
  readonly #processes: PadeProcessView;
  readonly #environment: DetectionEnvironment;

  constructor(files: PadeFileSystem, processes: PadeProcessView, environment: DetectionEnvironment) {
    this.#files = files;
    this.#processes = processes;
    this.#environment = environment;
  }

  async detect(projectRoot: string): Promise<PadeLink | undefined> {
    return decideLink(await this.facts(projectRoot));
  }

  /** Where PADE writes its per-project discovery files; watch it to notice a bridge appearing after `detect`. */
  bridgeDirectory(): string | undefined {
    const data = this.#dataDirectory();
    return data === undefined ? undefined : this.#files.join(data, BRIDGE_FOLDER);
  }

  async facts(root: string): Promise<DetectionFacts> {
    const { variables, home, isWindows } = this.#environment;
    const data = this.#dataDirectory();
    const conversation = sessionId(nonBlank(variables[CONVERSATION_VARIABLE]));
    const modelStateRecords =
      data === undefined
        ? []
        : await this.#modelStateRecords(this.#files.join(data, MODEL_STATE_FOLDER), root, this.#agentStores());
    const copilot = conversation === undefined ? undefined : await this.#copilotRecord(home, conversation, root);
    return {
      bridges: data === undefined ? [] : await this.#bridges(this.#files.join(data, BRIDGE_FOLDER), root, isWindows),
      conversationFromEnvironment: conversation,
      launchEvidence: this.#launchEvidence(data),
      isPadeRunning: this.#processes.isPadeRunning(),
      records: copilot === undefined ? modelStateRecords : [...modelStateRecords, copilot],
      now: this.#environment.now()
    };
  }

  #dataDirectory(): string | undefined {
    const { variables, home, isWindows } = this.#environment;
    if (!isWindows) {
      return this.#files.join(home, ".pade");
    }

    const localAppData = variables[LOCAL_APP_DATA_VARIABLE];
    return localAppData === undefined ? undefined : this.#files.join(localAppData, "pade");
  }

  #agentStores(): AgentStores {
    const { variables, home, isWindows } = this.#environment;
    const claude = nonBlank(variables[CLAUDE_CONFIG_VARIABLE]) ?? this.#files.join(home, ".claude");
    const codex = nonBlank(variables[CODEX_HOME_VARIABLE]) ?? this.#files.join(home, ".codex");
    return {
      claudeProjects: this.#files.join(claude, "projects"),
      codexSessions: this.#files.join(codex, "sessions"),
      isCaseInsensitive: isWindows
    };
  }

  #launchEvidence(data: string | undefined): ReadonlySet<LaunchEvidence> {
    const { variables, isWindows } = this.#environment;
    const webview = nonBlank(variables[WEBVIEW_FOLDER_VARIABLE]);
    const evidence = new Set<LaunchEvidence>();
    if (nonBlank(variables[CONVERSATION_VARIABLE]) !== undefined) {
      evidence.add("agentTerminalEnvironment");
    }

    if (webview !== undefined && data !== undefined) {
      const folderPrefix = `${comparablePath(this.#files.join(data, WEBVIEW_FOLDER), isWindows)}/`;
      if (comparablePath(webview, isWindows).startsWith(folderPrefix)) {
        evidence.add("padeAppEnvironment");
      }
    }

    if (this.#processes.hasPadeAncestor()) {
      evidence.add("padeAncestor");
    }

    return evidence;
  }

  async #bridges(directory: string, projectRoot: string, isWindows: boolean): Promise<readonly BridgeCandidate[]> {
    const candidates: BridgeCandidate[] = [];
    for (const path of await this.#files.jsonFiles(directory)) {
      const text = await this.#files.readSmall(path);
      const file = text === undefined ? undefined : parseBridgeFile(text);
      const isThisProject =
        file !== undefined &&
        isSamePath(file.projectRoot, projectRoot, isWindows) &&
        isBridgeEndpoint(file.endpoint, isWindows);
      if (isThisProject) {
        candidates.push({
          file,
          isWriterAlive: this.#processes.isPadeAlive(file.processId)
        });
      }
    }
    return candidates;
  }

  async #modelStateRecords(
    directory: string,
    projectRoot: string,
    stores: AgentStores
  ): Promise<readonly PadeSessionRecord[]> {
    const records: PadeSessionRecord[] = [];
    for (const path of await this.#files.jsonFiles(directory)) {
      const record = await this.#modelStateRecord(path, projectRoot, stores);
      if (record !== undefined) {
        records.push(record);
      }
    }
    return records;
  }

  async #modelStateRecord(
    file: string,
    projectRoot: string,
    stores: AgentStores
  ): Promise<PadeSessionRecord | undefined> {
    const text = await this.#files.readSmall(file);
    const state = text === undefined ? undefined : parseModelState(text);
    if (state?.transcript === undefined) {
      return undefined;
    }

    const lastActive = epochMillis(
      Math.max(await this.#files.modifiedAt(file), await this.#files.modifiedAt(state.transcript))
    );
    const owner = ownerOf(state.transcript, stores);
    switch (owner.kind) {
      case "claude": {
        const id = state.agentSession ?? sessionId(fileStem(file));
        const isThisProject = isClaudeProjectOf(owner.projectName, projectRoot);
        return isThisProject && id !== undefined
          ? {
              conversationId: id,
              agent: "claude",
              lastActive
            }
          : undefined;
      }
      case "codex":
        return this.#codexRecord(state.transcript, projectRoot, lastActive, stores.isCaseInsensitive);
      case "unknown":
        return undefined;
    }
  }

  async #codexRecord(
    rollout: string,
    projectRoot: string,
    lastActive: EpochMillis,
    isCaseInsensitive: boolean
  ): Promise<PadeSessionRecord | undefined> {
    const line = await this.#files.firstLine(rollout);
    const meta = line === undefined ? undefined : parseCodexRollout(line);
    const isResumable = meta?.isInteractive === true && isSamePath(meta.cwd, projectRoot, isCaseInsensitive);
    return isResumable
      ? {
          conversationId: meta.sessionId,
          agent: "codex",
          lastActive
        }
      : undefined;
  }

  /** Copilot keeps no model-state file; PADE pins its session to PADE's conversation id, so the id finds its folder. */
  async #copilotRecord(
    home: string,
    conversation: SessionId,
    projectRoot: string
  ): Promise<PadeSessionRecord | undefined> {
    const workspace = this.#files.join(home, ...COPILOT_WORKSPACE, conversation, "workspace.yaml");
    const text = await this.#files.readSmall(workspace);
    const cwd = text === undefined ? undefined : parseCopilotWorkspaceCwd(text);
    if (cwd === undefined || !isSamePath(cwd, projectRoot, this.#environment.isWindows)) {
      return undefined;
    }

    return {
      conversationId: conversation,
      agent: "copilot",
      lastActive: await this.#files.modifiedAt(workspace)
    };
  }
}
