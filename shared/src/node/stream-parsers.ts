import type { StreamSignal } from "@/shared/src/agent/run-transcript.ts";
import { sessionId } from "@/shared/src/walkthrough/brands.ts";

import type { JsonObject } from "./json-lines.ts";
import { booleanOf, childOf, listOf, numberOf, objectOrUndefined, stringOf } from "./json-lines.ts";
import type { StreamParser } from "./stream-parser.ts";
import type { ToolActivity, ToolVocabulary } from "./tool-activity.ts";
import { toolUse } from "./tool-activity.ts";

const EMPTY: JsonObject = {};

/** The session signal when the member `name` holds an id. */
const sessionSignal = (json: JsonObject, name: string) => {
  const id = sessionId(stringOf(json, name));
  return (
    id === undefined
      ? []
      : [
          {
            kind: "session",
            id
          }
        ]
  ) satisfies readonly StreamSignal[];
};

const warningOf = (message: string | undefined) =>
  (message === undefined
    ? []
    : [
        {
          kind: "warning",
          message
        }
      ]) satisfies readonly StreamSignal[];

const CLAUDE_TOOLS: ToolVocabulary = {
  Read: toolUse("read", "file_path"),
  Grep: toolUse("search", "pattern"),
  Glob: toolUse("list", "pattern"),
  LS: toolUse("list", "path")
};

/** `claude -p --output-format stream-json --verbose --include-partial-messages`. */
export const createClaudeParser = (activity: ToolActivity) => {
  let hasStreamedText = false;

  const textBlock = (text: string) => {
    if (hasStreamedText) {
      hasStreamedText = false;
      return { kind: "block-end" } satisfies StreamSignal;
    }

    return {
      kind: "text-block",
      text
    } satisfies StreamSignal;
  };

  const streamEvent = (json: JsonObject) => {
    const delta = childOf(childOf(json, "event") ?? EMPTY, "delta");
    if (delta === undefined) {
      return [] satisfies readonly StreamSignal[];
    }

    const text = stringOf(delta, "text");
    if (stringOf(delta, "type") !== "text_delta" || text === undefined) {
      return [] satisfies readonly StreamSignal[];
    }

    hasStreamedText = true;
    return [
      {
        kind: "text-delta",
        text
      }
    ] satisfies readonly StreamSignal[];
  };

  const assistant = (json: JsonObject) =>
    listOf(childOf(json, "message") ?? EMPTY, "content").flatMap<StreamSignal>(block => {
      switch (stringOf(block, "type")) {
        case "text":
          return [textBlock(stringOf(block, "text") ?? "")] satisfies readonly StreamSignal[];
        case "tool_use":
          return activity.toolCall(stringOf(block, "name") ?? "", childOf(block, "input"), CLAUDE_TOOLS);
        default:
          return [] satisfies readonly StreamSignal[];
      }
    });

  const result = (json: JsonObject) => {
    const isError = booleanOf(json, "is_error") === true || stringOf(json, "subtype") !== "success";
    const text = stringOf(json, "result");
    const outcome: StreamSignal = isError
      ? {
          kind: "failure",
          message: nonBlank(text) ?? stringOf(json, "subtype") ?? "Claude Code reported an error"
        }
      : {
          kind: "result",
          text
        };
    return [...sessionSignal(json, "session_id"), outcome] satisfies readonly StreamSignal[];
  };

  return {
    parse(line) {
      const json = objectOrUndefined(line);
      if (json === undefined || stringOf(json, "parent_tool_use_id") !== undefined) {
        return [];
      }

      switch (stringOf(json, "type")) {
        case "system":
          return stringOf(json, "subtype") === "init" ? sessionSignal(json, "session_id") : [];
        case "stream_event":
          return streamEvent(json);
        case "assistant":
          return assistant(json);
        case "result":
          return result(json);
        default:
          return [];
      }
    }
  } satisfies StreamParser;
};

const nonBlank = (text: string | undefined) => (text !== undefined && text.trim().length > 0 ? text : undefined);

const SHELL_WRAPPER = /\s-(?:Command|lc|c)\s+([\s\S]+)$/;

/** `"C:\…\pwsh.exe" -Command 'Get-Content x'` or `/bin/zsh -lc 'rg x'` becomes the command the agent meant. */
export const innerCommand = (command: string) => {
  const inner = SHELL_WRAPPER.exec(command)?.[1]?.trim();
  if (inner === undefined) {
    return command;
  }

  const first = inner.charAt(0);
  const isQuoted = inner.length >= 2 && inner.endsWith(first) && (first === "'" || first === '"');
  return isQuoted ? inner.slice(1, -1) : inner;
};

/** `codex exec --json` (and `codex exec resume --json`). */
export const createCodexParser = (activity: ToolActivity) => {
  const started = (item: JsonObject) => {
    const progress = (() => {
      switch (stringOf(item, "type")) {
        case "command_execution": {
          const command = stringOf(item, "command");
          return command === undefined ? undefined : activity.running(innerCommand(command));
        }
        case "mcp_tool_call": {
          const tool = stringOf(item, "tool");
          return tool === undefined ? undefined : activity.using(tool);
        }
        case "web_search":
          return activity.searching(stringOf(item, "query"));
        default:
          return undefined;
      }
    })();
    return (
      progress === undefined
        ? []
        : [
            {
              kind: "progress",
              text: progress
            }
          ]
    ) satisfies readonly StreamSignal[];
  };

  const completed = (item: JsonObject) => {
    const text = stringOf(item, "text");
    return (
      stringOf(item, "type") === "agent_message" && text !== undefined
        ? [
            {
              kind: "text-block",
              text
            }
          ]
        : []
    ) satisfies readonly StreamSignal[];
  };

  return {
    parse(line) {
      const json = objectOrUndefined(line);
      if (json === undefined) {
        return [];
      }

      const item = childOf(json, "item");
      switch (stringOf(json, "type")) {
        case "thread.started":
          return sessionSignal(json, "thread_id");
        case "item.started":
          return item === undefined ? [] : started(item);
        case "item.completed":
          return item === undefined ? [] : completed(item);
        case "turn.completed":
          return [
            {
              kind: "result",
              text: undefined
            }
          ];
        case "turn.failed":
          return [
            {
              kind: "failure",
              message: stringOf(childOf(json, "error") ?? EMPTY, "message") ?? "Codex turn failed"
            }
          ];
        case "error":
          return warningOf(stringOf(json, "message"));
        default:
          return [];
      }
    }
  } satisfies StreamParser;
};

const OPENCODE_TOOLS: ToolVocabulary = {
  read: toolUse("read", "filePath"),
  grep: toolUse("search", "pattern"),
  glob: toolUse("list", "pattern"),
  list: toolUse("list", "path"),
  bash: toolUse("run", "command")
};

/** `opencode run --format json`; there is no final result line, the process exit ends the run. */
export const createOpencodeParser = (activity: ToolActivity) => {
  const errorMessage = (json: JsonObject) => {
    const error = childOf(json, "error");
    if (error === undefined) {
      return "opencode reported an error";
    }

    return (
      stringOf(childOf(error, "data") ?? EMPTY, "message") ?? stringOf(error, "name") ?? "opencode reported an error"
    );
  };

  return {
    parse(line) {
      const json = objectOrUndefined(line);
      if (json === undefined) {
        return [];
      }

      const part = childOf(json, "part") ?? EMPTY;
      const signals = (() => {
        switch (stringOf(json, "type")) {
          case "tool_use":
            return activity.toolCall(
              stringOf(part, "tool") ?? "",
              childOf(childOf(part, "state") ?? EMPTY, "input"),
              OPENCODE_TOOLS
            );
          case "text": {
            const text = stringOf(part, "text");
            return (
              text === undefined
                ? []
                : [
                    {
                      kind: "text-block",
                      text
                    }
                  ]
            ) satisfies readonly StreamSignal[];
          }
          case "error":
            return [
              {
                kind: "failure",
                message: errorMessage(json)
              }
            ] satisfies readonly StreamSignal[];
          default:
            return [] satisfies readonly StreamSignal[];
        }
      })();
      return [...sessionSignal(json, "sessionID"), ...signals];
    }
  } satisfies StreamParser;
};

const COPILOT_TOOLS: ToolVocabulary = {
  view: toolUse("read", "path"),
  grep: toolUse("search", "pattern"),
  glob: toolUse("list", "pattern"),
  powershell: toolUse("run", "command"),
  bash: toolUse("run", "command")
};

/** `copilot --output-format json`; the session id arrives only on the closing `result` line. */
export const createCopilotParser = (activity: ToolActivity) => {
  const streamedMessages = new Set<string>();

  const delta = (data: JsonObject) => {
    const text = stringOf(data, "deltaContent");
    if (text === undefined) {
      return [] satisfies readonly StreamSignal[];
    }

    const messageId = stringOf(data, "messageId");
    if (messageId !== undefined) {
      streamedMessages.add(messageId);
    }

    return [
      {
        kind: "text-delta",
        text
      }
    ] satisfies readonly StreamSignal[];
  };

  const message = (data: JsonObject) => {
    const messageId = stringOf(data, "messageId");
    if (messageId !== undefined && streamedMessages.has(messageId)) {
      return [{ kind: "block-end" }] satisfies readonly StreamSignal[];
    }

    const content = stringOf(data, "content") ?? "";
    return (
      content.trim().length === 0
        ? []
        : [
            {
              kind: "text-block",
              text: content
            }
          ]
    ) satisfies readonly StreamSignal[];
  };

  const result = (json: JsonObject) => {
    const exitCode = Math.trunc(numberOf(json, "exitCode") ?? 0);
    const outcome: readonly StreamSignal[] =
      exitCode === 0
        ? [
            {
              kind: "result",
              text: undefined
            }
          ]
        : [];
    return [...sessionSignal(json, "sessionId"), ...outcome] satisfies readonly StreamSignal[];
  };

  return {
    parse(line) {
      const json = objectOrUndefined(line);
      if (json === undefined) {
        return [];
      }

      const data = childOf(json, "data") ?? EMPTY;
      switch (stringOf(json, "type")) {
        case "assistant.message_delta":
          return delta(data);
        case "assistant.message":
          return message(data);
        case "tool.execution_start":
          return activity.toolCall(stringOf(data, "toolName") ?? "", childOf(data, "arguments"), COPILOT_TOOLS);
        case "session.error":
          return warningOf(stringOf(data, "message"));
        case "result":
          return result(json);
        default:
          return [];
      }
    }
  } satisfies StreamParser;
};

const GEMINI_TOOLS: ToolVocabulary = {
  read_file: toolUse("read", "file_path", "absolute_path"),
  read_many_files: toolUse("read"),
  search_file_content: toolUse("search", "pattern"),
  grep_search: toolUse("search", "pattern"),
  grep: toolUse("search", "pattern"),
  glob: toolUse("list", "pattern"),
  list_directory: toolUse("list", "dir_path", "path"),
  ls: toolUse("list", "dir_path", "path")
};

/** `gemini --output-format stream-json` (init, message, tool_use, tool_result, error, result). */
export const createGeminiParser = (activity: ToolActivity) => {
  const message = (json: JsonObject) => {
    const content = stringOf(json, "content");
    if (stringOf(json, "role") !== "assistant" || content === undefined) {
      return [] satisfies readonly StreamSignal[];
    }

    return (
      booleanOf(json, "delta") === true
        ? [
            {
              kind: "text-delta",
              text: content
            }
          ]
        : [
            {
              kind: "text-block",
              text: content
            }
          ]
    ) satisfies readonly StreamSignal[];
  };

  const result = (json: JsonObject) => {
    if (stringOf(json, "status") === "success") {
      return [
        {
          kind: "result",
          text: undefined
        }
      ] satisfies readonly StreamSignal[];
    }

    const message = stringOf(childOf(json, "error") ?? EMPTY, "message") ?? "Gemini CLI reported an error";
    return [
      {
        kind: "failure",
        message
      }
    ] satisfies readonly StreamSignal[];
  };

  return {
    parse(line) {
      const json = objectOrUndefined(line);
      if (json === undefined) {
        return [];
      }

      switch (stringOf(json, "type")) {
        case "init":
          return sessionSignal(json, "session_id");
        case "message":
          return message(json);
        case "tool_use":
          return activity.toolCall(stringOf(json, "tool_name") ?? "", childOf(json, "parameters"), GEMINI_TOOLS);
        case "error":
          return warningOf(stringOf(json, "message"));
        case "result":
          return result(json);
        default:
          return [];
      }
    }
  } satisfies StreamParser;
};
