import { z } from "zod";

import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import { StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import {
  objectOrUndefined,
  optionalJsonObjectSchema,
  optionalNumberSchema
} from "@/shared/src/node/stream-parsers/json-lines.ts";
import { sessionSignal, warningOf } from "@/shared/src/node/stream-parsers/signals.ts";
import type { StreamParser } from "@/shared/src/node/stream-parsers/stream-parser.ts";
import type { ToolActivity, ToolVocabulary } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { ToolAction, toolUse } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { optionalTextSchema } from "@/shared/src/text.ts";

const COPILOT_TOOLS: ToolVocabulary = {
  view: toolUse({
    action: ToolAction.READ,
    targetNames: ["path"]
  }),
  grep: toolUse({
    action: ToolAction.SEARCH,
    targetNames: ["pattern"]
  }),
  glob: toolUse({
    action: ToolAction.LIST,
    targetNames: ["pattern"]
  }),
  powershell: toolUse({
    action: ToolAction.RUN,
    targetNames: ["command"]
  }),
  bash: toolUse({
    action: ToolAction.RUN,
    targetNames: ["command"]
  })
};

const copilotDataSchema = z.object({
  deltaContent: optionalTextSchema,
  messageId: optionalTextSchema,
  content: optionalTextSchema,
  toolName: optionalTextSchema,
  arguments: optionalJsonObjectSchema,
  message: optionalTextSchema
});

const copilotLineSchema = z.object({
  type: optionalTextSchema,
  sessionId: optionalTextSchema,
  exitCode: optionalNumberSchema,
  data: copilotDataSchema.optional().catch(undefined)
});

type CopilotData = z.infer<typeof copilotDataSchema>;

type CopilotLine = z.infer<typeof copilotLineSchema>;

/** `copilot --output-format json`; the session id arrives only on the closing `result` line. */
export function createCopilotParser(activity: ToolActivity) {
  const streamedMessages = new Set<string>();

  function delta({ deltaContent: text, messageId }: CopilotData) {
    if (text === undefined) {
      return [] satisfies readonly StreamSignal[];
    }

    if (messageId !== undefined) {
      streamedMessages.add(messageId);
    }

    return [
      {
        kind: StreamSignalKind.TEXT_DELTA,
        text
      }
    ] satisfies readonly StreamSignal[];
  }

  function message({ messageId, content = "" }: CopilotData) {
    const isAlreadyStreamed = messageId !== undefined && streamedMessages.has(messageId);
    if (isAlreadyStreamed) {
      return [{ kind: StreamSignalKind.BLOCK_END }] satisfies readonly StreamSignal[];
    }

    return (
      content.trim().length === 0
        ? []
        : [
            {
              kind: StreamSignalKind.TEXT_BLOCK,
              text: content
            }
          ]
    ) satisfies readonly StreamSignal[];
  }

  function result({ exitCode, sessionId: session }: CopilotLine) {
    const outcome: readonly StreamSignal[] =
      Math.trunc(exitCode ?? 0) === 0
        ? [
            {
              kind: StreamSignalKind.RESULT,
              text: undefined
            }
          ]
        : [];
    return [...sessionSignal(session), ...outcome] satisfies readonly StreamSignal[];
  }

  return {
    parse(line) {
      const json = copilotLineSchema.safeParse(objectOrUndefined(line)).data;
      if (json === undefined) {
        return [];
      }

      const data = json.data ?? copilotDataSchema.parse({});
      switch (json.type) {
        case "assistant.message_delta":
          return delta(data);
        case "assistant.message":
          return message(data);
        case "tool.execution_start":
          return activity.toolCall({
            tool: data.toolName ?? "",
            input: data.arguments,
            vocabulary: COPILOT_TOOLS
          });
        case "session.error":
          return warningOf(data.message);
        case "result":
          return result(json);
        default:
          return [];
      }
    }
  } satisfies StreamParser;
}
