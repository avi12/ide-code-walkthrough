import { z } from "zod";

import { StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import {
  lenientList,
  lenientObject,
  objectOrUndefined,
  optionalBooleanSchema,
  optionalJsonObjectSchema
} from "@/shared/src/node/stream-parsers/json-lines.ts";
import { sessionSignal } from "@/shared/src/node/stream-parsers/signals.ts";
import type { StreamParser } from "@/shared/src/node/stream-parsers/stream-parser.ts";
import type { ToolActivity, ToolVocabulary } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { ToolAction, toolUse } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { nonBlank, optionalTextSchema } from "@/shared/src/text.ts";

const CLAUDE_TOOLS: ToolVocabulary = {
  Read: toolUse({
    action: ToolAction.READ,
    targetNames: ["file_path"]
  }),
  Grep: toolUse({
    action: ToolAction.SEARCH,
    targetNames: ["pattern"]
  }),
  Glob: toolUse({
    action: ToolAction.LIST,
    targetNames: ["pattern"]
  }),
  LS: toolUse({
    action: ToolAction.LIST,
    targetNames: ["path"]
  })
};

const claudeBlockSchema = z.object({
  type: optionalTextSchema,
  text: optionalTextSchema,
  name: optionalTextSchema,
  input: optionalJsonObjectSchema
});

const claudeLineSchema = z.object({
  type: optionalTextSchema,
  subtype: optionalTextSchema,
  parent_tool_use_id: optionalTextSchema,
  session_id: optionalTextSchema,
  is_error: optionalBooleanSchema,
  result: optionalTextSchema,
  event: lenientObject({
    delta: lenientObject({
      type: optionalTextSchema,
      text: optionalTextSchema
    })
  }),
  message: lenientObject({ content: lenientList(claudeBlockSchema) })
});

type ClaudeLine = z.infer<typeof claudeLineSchema>;

/** `claude -p --output-format stream-json --verbose --include-partial-messages`. */
export function createClaudeParser(activity: ToolActivity) {
  let hasStreamedText = false;

  function textBlock(text: string) {
    if (hasStreamedText) {
      hasStreamedText = false;
      return { kind: StreamSignalKind.BLOCK_END } satisfies StreamSignal;
    }

    return {
      kind: StreamSignalKind.TEXT_BLOCK,
      text
    } satisfies StreamSignal;
  }

  function streamEvent({ event }: ClaudeLine) {
    const text = event?.delta?.text;
    if (event?.delta?.type !== "text_delta" || text === undefined) {
      return [] satisfies readonly StreamSignal[];
    }

    hasStreamedText = true;
    return [
      {
        kind: StreamSignalKind.TEXT_DELTA,
        text
      }
    ] satisfies readonly StreamSignal[];
  }

  function assistant({ message }: ClaudeLine) {
    return (message?.content ?? []).flatMap<StreamSignal>(block => {
      switch (block.type) {
        case "text":
          return [textBlock(block.text ?? "")] satisfies readonly StreamSignal[];
        case "tool_use":
          return activity.toolCall({
            tool: block.name ?? "",
            input: block.input,
            vocabulary: CLAUDE_TOOLS
          });
        default:
          return [] satisfies readonly StreamSignal[];
      }
    });
  }

  function result({ is_error: hasFailed, subtype, result: text, session_id: session }: ClaudeLine) {
    const isError = hasFailed === true || subtype !== "success";
    const outcome: StreamSignal = isError
      ? {
          kind: StreamSignalKind.FAILURE,
          message: nonBlank(text) ?? subtype ?? "Claude Code reported an error"
        }
      : {
          kind: StreamSignalKind.RESULT,
          text
        };
    return [...sessionSignal(session), outcome] satisfies readonly StreamSignal[];
  }

  return {
    parse(line) {
      const json = claudeLineSchema.safeParse(objectOrUndefined(line)).data;
      if (json === undefined || json.parent_tool_use_id !== undefined) {
        return [];
      }

      switch (json.type) {
        case "system":
          return json.subtype === "init" ? sessionSignal(json.session_id) : [];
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
}
