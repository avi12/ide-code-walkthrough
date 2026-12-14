import { z } from "zod";

import type { AgentId, Effort } from "@/shared/src/agent-contract.ts";
import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import { createGuard } from "@/shared/src/guard.ts";
import type { ModelId, SessionId } from "@/shared/src/model.ts";
import {
  createClaudeParser,
  createCodexParser,
  createCopilotParser,
  createOpencodeParser
} from "@/shared/src/node/stream-parsers/stream-parsers.ts";
import { createToolActivity } from "@/shared/src/node/stream-parsers/tool-activity.ts";

import { ACP_CLI_TOOLS, ACP_CLIS } from "./cli-acp-table.ts";
import { AGY_ARGUMENTS, agyInput, createAgyParser } from "./cli-agy.ts";

/** The CLIs run once per question, each with its own flags and output format. */
export const HEADLESS_CLI_TOOLS = [
  "claude",
  "codex",
  "opencode",
  "copilot",
  "agy"
] as const satisfies readonly AgentId[];
export type HeadlessCliTool = (typeof HEADLESS_CLI_TOOLS)[number];

export const CLI_TOOLS = [...HEADLESS_CLI_TOOLS, ...ACP_CLI_TOOLS] as const satisfies readonly AgentId[];
export type CliTool = (typeof CLI_TOOLS)[number];

export const isCliTool = createGuard(z.enum(CLI_TOOLS));

export const CLI_DISPLAY_NAMES: Readonly<Record<CliTool, string>> = {
  claude: "Claude Code",
  codex: "Codex",
  opencode: "opencode",
  copilot: "GitHub Copilot CLI",
  agy: "Antigravity CLI",
  gemini: ACP_CLIS.gemini.name,
  "cursor-agent": ACP_CLIS["cursor-agent"].name,
  qwen: ACP_CLIS.qwen.name,
  grok: ACP_CLIS.grok.name,
  kimi: ACP_CLIS.kimi.name,
  goose: ACP_CLIS.goose.name,
  droid: ACP_CLIS.droid.name,
  "kiro-cli": ACP_CLIS["kiro-cli"].name,
  cline: ACP_CLIS.cline.name,
  "vibe-acp": ACP_CLIS["vibe-acp"].name
};

/** What the ACP registry calls the CLIs it names otherwise. */
export const CLI_REGISTRY_NAMES: Readonly<Partial<Record<CliTool, string>>> = {
  claude: "Claude Agent",
  codex: "Codex",
  copilot: "GitHub Copilot",
  agy: "Google Antigravity"
};

/** The executable name searched for; the same as the agent id for every CLI. */
export function executableName(tool: CliTool) {
  return tool;
}

/** The arguments and environment for one headless, read-only CLI run; the prompt always goes to stdin (`cliInput`). */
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

const COMMON_ENVIRONMENT: Readonly<Record<string, string>> = { NO_COLOR: "1" };

function modelFlag(tool: HeadlessCliTool) {
  return tool === BuiltInAgentId.CODEX ? "-m" : "--model";
}

function effortArguments({ tool, effort }: { tool: HeadlessCliTool; effort: Effort | undefined }) {
  if (effort === undefined) {
    return [] satisfies readonly string[];
  }

  switch (tool) {
    case BuiltInAgentId.CLAUDE:
    case BuiltInAgentId.COPILOT:
    case BuiltInAgentId.AGY:
      return ["--effort", effort] satisfies readonly string[];
    case BuiltInAgentId.CODEX:
      return ["-c", `model_reasoning_effort=${effort}`] satisfies readonly string[];
    case BuiltInAgentId.OPENCODE:
      return ["--variant", effort] satisfies readonly string[];
  }
}

export interface InvocationOptions {
  readonly resume?: SessionId | undefined;
  readonly model?: ModelId | undefined;
  readonly effort?: Effort | undefined;
}

function argumentsFor({
  tool,
  id,
  tuning
}: {
  tool: HeadlessCliTool;
  id: string | undefined;
  tuning: readonly string[];
}) {
  switch (tool) {
    case BuiltInAgentId.CLAUDE:
      return [...CLAUDE, ...tuning, ...(id === undefined ? [] : ["--resume", id])] satisfies readonly string[];
    case BuiltInAgentId.CODEX:
      return (
        id === undefined
          ? ["exec", ...CODEX_OPTIONS, ...tuning, "-"]
          : ["exec", "resume", ...CODEX_OPTIONS, ...tuning, id, "-"]
      ) satisfies readonly string[];
    case BuiltInAgentId.OPENCODE:
      return [
        "run",
        "--format",
        "json",
        ...tuning,
        ...(id === undefined ? [] : ["--session", id])
      ] satisfies readonly string[];
    case BuiltInAgentId.COPILOT:
      return [...COPILOT, ...tuning, ...(id === undefined ? [] : [`--resume=${id}`])] satisfies readonly string[];
    case BuiltInAgentId.AGY:
      return [
        ...AGY_ARGUMENTS,
        ...tuning,
        ...(id === undefined ? [] : ["--conversation", id])
      ] satisfies readonly string[];
  }
}

/** What is written to the CLI's stdin for `prompt`. */
export function cliInput({ tool, prompt }: { tool: HeadlessCliTool; prompt: string }) {
  return tool === BuiltInAgentId.AGY ? agyInput(prompt) : prompt;
}

export function cliInvocation({ tool, options = {} }: { tool: HeadlessCliTool; options?: InvocationOptions }) {
  const model = options.model === undefined ? [] : [modelFlag(tool), options.model];
  const tuning = [
    ...model,
    ...effortArguments({
      tool,
      effort: options.effort
    })
  ];
  const environment =
    tool === BuiltInAgentId.OPENCODE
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
    isWindowsAppsHidden: tool === BuiltInAgentId.CODEX
  } satisfies CliInvocation;
}

export function cliParser({ tool, projectRoot }: { tool: HeadlessCliTool; projectRoot: string }) {
  const activity = createToolActivity(projectRoot);
  switch (tool) {
    case BuiltInAgentId.CLAUDE:
      return createClaudeParser(activity);
    case BuiltInAgentId.CODEX:
      return createCodexParser(activity);
    case BuiltInAgentId.OPENCODE:
      return createOpencodeParser(activity);
    case BuiltInAgentId.COPILOT:
      return createCopilotParser(activity);
    case BuiltInAgentId.AGY:
      return createAgyParser(activity);
  }
}

/** PATH without the WindowsApps folders that hold Store app aliases. */
export function pathWithoutWindowsApps({ path, separator }: { path: string; separator: string }) {
  return path
    .split(separator)
    .filter(entry => !entry.toLowerCase().includes("windowsapps"))
    .join(separator);
}
