import { z } from "zod";

import { StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import { lenientObject, objectOrUndefined } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { sessionSignal, warningOf } from "@/shared/src/node/stream-parsers/signals.ts";
import type { StreamParser } from "@/shared/src/node/stream-parsers/stream-parser.ts";
import type { ToolActivity } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { optionalTextSchema } from "@/shared/src/text.ts";

const SHELL_WRAPPER = /\s-(?:Command|lc|c)\s+([\s\S]+)$/;

/** `"C:\…\pwsh.exe" -Command 'Get-Content x'` or `/bin/zsh -lc 'rg x'` becomes the command the agent meant. */
export function innerCommand(command: string) {
  const inner = SHELL_WRAPPER.exec(command)?.[1]?.trim();
  if (inner === undefined) {
    return command;
  }

  const first = inner.charAt(0);
  const isQuoted = inner.length >= 2 && inner.endsWith(first) && (first === "'" || first === '"');
  return isQuoted ? inner.slice(1, -1) : inner;
}

const codexItemSchema = z.object({
  type: optionalTextSchema,
  command: optionalTextSchema,
  tool: optionalTextSchema,
  query: optionalTextSchema,
  text: optionalTextSchema
});

const codexLineSchema = z.object({
  type: optionalTextSchema,
  thread_id: optionalTextSchema,
  message: optionalTextSchema,
  error: lenientObject({ message: optionalTextSchema }),
  item: codexItemSchema.optional().catch(undefined)
});

type CodexItem = z.infer<typeof codexItemSchema>;

/** `codex exec --json` (and `codex exec resume --json`). */
export function createCodexParser(activity: ToolActivity) {
  function started({ type, command, tool, query }: CodexItem) {
    const progress = (() => {
      switch (type) {
        case "command_execution":
          return command === undefined ? undefined : activity.running(innerCommand(command));
        case "mcp_tool_call":
          return tool === undefined ? undefined : activity.using(tool);
        case "web_search":
          return activity.searching(query);
        default:
          return undefined;
      }
    })();
    return (
      progress === undefined
        ? []
        : [
            {
              kind: StreamSignalKind.PROGRESS,
              text: progress
            }
          ]
    ) satisfies readonly StreamSignal[];
  }

  function completed({ type, text }: CodexItem) {
    return (
      type === "agent_message" && text !== undefined
        ? [
            {
              kind: StreamSignalKind.TEXT_BLOCK,
              text
            }
          ]
        : []
    ) satisfies readonly StreamSignal[];
  }

  return {
    parse(line) {
      const json = codexLineSchema.safeParse(objectOrUndefined(line)).data;
      if (json === undefined) {
        return [];
      }

      const { item } = json;
      switch (json.type) {
        case "thread.started":
          return sessionSignal(json.thread_id);
        case "item.started":
          return item === undefined ? [] : started(item);
        case "item.completed":
          return item === undefined ? [] : completed(item);
        case "turn.completed":
          return [
            {
              kind: StreamSignalKind.RESULT,
              text: undefined
            }
          ];
        case "turn.failed":
          return [
            {
              kind: StreamSignalKind.FAILURE,
              message: json.error?.message ?? "Codex turn failed"
            }
          ];
        case "error":
          return warningOf(json.message);
        default:
          return [];
      }
    }
  } satisfies StreamParser;
}
