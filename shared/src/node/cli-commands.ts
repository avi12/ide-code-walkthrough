import type { AgentId, Effort } from "@/shared/src/agent-contract.ts";
import type { ModelId, SessionId } from "@/shared/src/model.ts";

import {
  createClaudeParser,
  createCodexParser,
  createCopilotParser,
  createGeminiParser,
  createOpencodeParser
} from "./stream-parsers.ts";
import { ToolActivity } from "./tool-activity.ts";

export const CLI_TOOLS = ["claude", "codex", "opencode", "copilot", "gemini"] as const satisfies readonly AgentId[];
export type CliTool = (typeof CLI_TOOLS)[number];

export function isCliTool(agent: AgentId): agent is CliTool {
  return (CLI_TOOLS as readonly AgentId[]).includes(agent);
}

export const CLI_DISPLAY_NAMES: Readonly<Record<CliTool, string>> = {
  claude: "Claude Code",
  codex: "Codex",
  opencode: "opencode",
  copilot: "GitHub Copilot CLI",
  gemini: "Gemini CLI"
};

/** The executable name searched for; the same as the agent id for every CLI. */
export function executableName(tool: CliTool) {
  return tool;
}

/** The arguments and environment for one headless, read-only CLI run; the prompt always goes to stdin. */
export interface CliInvocation {
  readonly arguments: readonly string[];
  readonly environment: Readonly<Record<string, string>>;
  /** Codex's Windows sandbox cannot start the Store `pwsh.exe` alias, so its folder is left off PATH. */
  readonly isWindowsAppsHidden: boolean;
}

/** Only the read and search tools exist for Claude Code; anything else that would prompt is denied. */
const CLAUDE = [
  "-p",
  "--output-format",
  "stream-json",
  "--verbose",
  "--include-partial-messages",
  "--tools",
  "Read,Grep,Glob",
  "--permission-mode",
  "dontAsk",
  "--strict-mcp-config"
];

const CODEX_OPTIONS = [
  "--json",
  "--skip-git-repo-check",
  "-c",
  "sandbox_mode=read-only",
  "-c",
  "approval_policy=never"
];

/** opencode merges this over the user's config: reading and searching allowed, everything else denied. */
export const OPENCODE_PERMISSIONS = JSON.stringify({
  permission: {
    "*": "deny",
    read: "allow",
    grep: "allow",
    glob: "allow",
    list: "allow",
    edit: "deny",
    bash: "deny",
    webfetch: "deny",
    websearch: "deny",
    task: "deny"
  }
});

const COPILOT = [
  "--output-format",
  "json",
  "--available-tools=view,grep,glob",
  "--deny-tool=write",
  "--deny-tool=shell",
  "--allow-all-tools",
  "--no-ask-user",
  "--no-auto-update",
  "--disable-builtin-mcps"
];

/** Gemini CLI runs headless when stdin is piped, and leaves out tools that need approval (edits, shell). */
const GEMINI = ["--output-format", "stream-json", "--approval-mode", "default"];

const COMMON_ENVIRONMENT: Readonly<Record<string, string>> = { NO_COLOR: "1" };

function modelFlag(tool: CliTool) {
  return tool === "codex" || tool === "gemini" ? "-m" : "--model";
}

function effortArguments({ tool, effort }: { tool: CliTool; effort: Effort | undefined }) {
  if (effort === undefined) {
    return [] satisfies readonly string[];
  }

  switch (tool) {
    case "claude":
    case "copilot":
      return ["--effort", effort] satisfies readonly string[];
    case "codex":
      return ["-c", `model_reasoning_effort=${effort}`] satisfies readonly string[];
    case "opencode":
      return ["--variant", effort] satisfies readonly string[];
    case "gemini":
      return [] satisfies readonly string[];
  }
}

export interface InvocationOptions {
  readonly resume?: SessionId | undefined;
  readonly model?: ModelId | undefined;
  readonly effort?: Effort | undefined;
}

function argumentsFor({ tool, id, tuning }: { tool: CliTool; id: string | undefined; tuning: readonly string[] }) {
  switch (tool) {
    case "claude":
      return [...CLAUDE, ...tuning, ...(id === undefined ? [] : ["--resume", id])] satisfies readonly string[];
    case "codex":
      return (
        id === undefined
          ? ["exec", ...CODEX_OPTIONS, ...tuning, "-"]
          : ["exec", "resume", ...CODEX_OPTIONS, ...tuning, id, "-"]
      ) satisfies readonly string[];
    case "opencode":
      return [
        "run",
        "--format",
        "json",
        ...tuning,
        ...(id === undefined ? [] : ["--session", id])
      ] satisfies readonly string[];
    case "copilot":
      return [...COPILOT, ...tuning, ...(id === undefined ? [] : [`--resume=${id}`])] satisfies readonly string[];
    case "gemini":
      return [...GEMINI, ...tuning, ...(id === undefined ? [] : ["--resume", id])] satisfies readonly string[];
  }
}

export function cliInvocation({ tool, options = {} }: { tool: CliTool; options?: InvocationOptions }) {
  const model = options.model === undefined ? [] : [modelFlag(tool), options.model];
  const tuning = [
    ...model,
    ...effortArguments({
      tool,
      effort: options.effort
    })
  ];
  const environment =
    tool === "opencode"
      ? {
          ...COMMON_ENVIRONMENT,
          OPENCODE_CONFIG_CONTENT: OPENCODE_PERMISSIONS
        }
      : COMMON_ENVIRONMENT;
  return {
    arguments: argumentsFor({
      tool,
      id: options.resume,
      tuning
    }),
    environment,
    isWindowsAppsHidden: tool === "codex"
  } satisfies CliInvocation;
}

export function cliParser({ tool, projectRoot }: { tool: CliTool; projectRoot: string }) {
  const activity = new ToolActivity(projectRoot);
  switch (tool) {
    case "claude":
      return createClaudeParser(activity);
    case "codex":
      return createCodexParser(activity);
    case "opencode":
      return createOpencodeParser(activity);
    case "copilot":
      return createCopilotParser(activity);
    case "gemini":
      return createGeminiParser(activity);
  }
}

/** PATH without the WindowsApps folders that hold Store app aliases. */
export function pathWithoutWindowsApps({ path, separator }: { path: string; separator: string }) {
  return path
    .split(separator)
    .filter(entry => !entry.toLowerCase().includes("windowsapps"))
    .join(separator);
}
