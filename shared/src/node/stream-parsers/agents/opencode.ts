import { z } from "zod";

import { StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import {
  lenientObject,
  objectOrUndefined,
  optionalJsonObjectSchema
} from "@/shared/src/node/stream-parsers/json-lines.ts";
import { sessionSignal } from "@/shared/src/node/stream-parsers/signals.ts";
import type { StreamParser } from "@/shared/src/node/stream-parsers/stream-parser.ts";
import type { ToolActivity, ToolVocabulary } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { ToolAction, toolUse } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { optionalTextSchema } from "@/shared/src/text.ts";

const OPENCODE_TOOLS: ToolVocabulary = {
  read: toolUse({
    action: ToolAction.READ,
    targetNames: ["filePath"]
  }),
  grep: toolUse({
    action: ToolAction.SEARCH,
    targetNames: ["pattern"]
  }),
  glob: toolUse({
    action: ToolAction.LIST,
    targetNames: ["pattern"]
  }),
  list: toolUse({
    action: ToolAction.LIST,
    targetNames: ["path"]
  }),
  bash: toolUse({
    action: ToolAction.RUN,
    targetNames: ["command"]
  })
};

const opencodeLineSchema = z.object({
  type: optionalTextSchema,
  sessionID: optionalTextSchema,
  part: lenientObject({
    tool: optionalTextSchema,
    text: optionalTextSchema,
    state: lenientObject({ input: optionalJsonObjectSchema })
  }),
  error: lenientObject({
    name: optionalTextSchema,
    data: lenientObject({ message: optionalTextSchema })
  })
});

/** `opencode run --format json`; there is no final result line, the process exit ends the run. */
export function createOpencodeParser(activity: ToolActivity) {
  return {
    parse(line) {
      const json = opencodeLineSchema.safeParse(objectOrUndefined(line)).data;
      if (json === undefined) {
        return [];
      }

      const { part, error } = json;
      const signals = (() => {
        switch (json.type) {
          case "tool_use":
            return activity.toolCall({
              tool: part?.tool ?? "",
              input: part?.state?.input,
              vocabulary: OPENCODE_TOOLS
            });
          case "text": {
            const text = part?.text;
            return (
              text === undefined
                ? []
                : [
                    {
                      kind: StreamSignalKind.TEXT_BLOCK,
                      text
                    }
                  ]
            ) satisfies readonly StreamSignal[];
          }
          case "error":
            return [
              {
                kind: StreamSignalKind.FAILURE,
                message: error?.data?.message ?? error?.name ?? "opencode reported an error"
              }
            ] satisfies readonly StreamSignal[];
          default:
            return [] satisfies readonly StreamSignal[];
        }
      })();
      return [...sessionSignal(json.sessionID), ...signals];
    }
  } satisfies StreamParser;
}
