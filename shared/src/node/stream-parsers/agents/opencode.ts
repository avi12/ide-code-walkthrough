import { z } from "zod";

import { StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import {
  lenientObject,
  objectOrUndefined,
  optionalJsonObjectSchema
} from "@/shared/src/node/stream-parsers/json-lines.ts";
import { sessionSignal, textSignal } from "@/shared/src/node/stream-parsers/signals.ts";
import type { StreamParser } from "@/shared/src/node/stream-parsers/stream-parser.ts";
import type { ToolActivity, ToolVocabulary } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { lists, reads, runs, searches } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { optionalTextSchema } from "@/shared/src/text.ts";

const OPENCODE_TOOLS: ToolVocabulary = {
  read: reads("filePath"),
  grep: searches("pattern"),
  glob: lists("pattern"),
  list: lists("path"),
  bash: runs("command")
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
      const session = sessionSignal(json.sessionID);
      switch (json.type) {
        case "tool_use":
          return [
            ...session,
            ...activity.toolCall({
              tool: part?.tool ?? "",
              input: part?.state?.input,
              vocabulary: OPENCODE_TOOLS
            })
          ];
        case "text":
          return [
            ...session,
            ...textSignal({
              kind: StreamSignalKind.TEXT_BLOCK,
              text: part?.text
            })
          ];
        case "error":
          return [
            ...session,
            {
              kind: StreamSignalKind.FAILURE,
              message: error?.data?.message ?? error?.name ?? "opencode reported an error"
            }
          ];
        default:
          return session;
      }
    }
  } satisfies StreamParser;
}
