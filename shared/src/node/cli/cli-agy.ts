// Google Antigravity CLI (`agy`): one headless turn, a JSON line in on stdin and JSON lines out.
import { z } from "zod";

import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import { StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import type { StreamParser } from "@/shared/src/node/stream-parsers/stream-parser.ts";
import type { ToolActivity, ToolVocabulary } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { toolUse } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { ToolAction } from "@/shared/src/node/stream-parsers/tool-activity.ts";
import { nonBlank } from "@/shared/src/text.ts";
import { sessionId } from "@/shared/src/walkthrough/model/brands.ts";

/** Session-only settings, never saved: reading is allowed, and a deny rule wins over anything the user allows. */
const READ_ONLY_SETTINGS = JSON.stringify({
  permissions: {
    allow: ["read_file(*)"],
    deny: ["write_file(*)", "command(*)", "mcp(*)", "execute_url(*)", "read_url(*)"]
  }
});

/** Not `--mode plan`, which writes a plan and waits for approval instead of answering. */
export const AGY_ARGUMENTS: readonly string[] = [
  "--input-format",
  "stream-json",
  "--output-format",
  "stream-json",
  "--disable-slash-commands",
  "--settings",
  READ_ONLY_SETTINGS
];

/** The prompt as the one message `--input-format stream-json` reads. */
export function agyInput(prompt: string) {
  return `${JSON.stringify({
    event: "user",
    message: {
      role: "user",
      content: prompt
    }
  })}\n`;
}

const AGY_TOOLS: ToolVocabulary = {
  read_file: toolUse({
    action: ToolAction.READ,
    targetNames: ["Path"]
  }),
  grep_search: toolUse({
    action: ToolAction.SEARCH,
    targetNames: ["Query", "Pattern"]
  }),
  find_by_name: toolUse({
    action: ToolAction.LIST,
    targetNames: ["Pattern", "SearchDirectory"]
  }),
  list_dir: toolUse({
    action: ToolAction.LIST,
    targetNames: ["DirectoryPath", "Path"]
  })
};

const EVENT = z.discriminatedUnion("event", [
  z.object({
    event: z.literal("init"),
    conversation_id: z.string()
  }),
  z.object({
    event: z.literal("step_update"),
    step_update: z.object({
      state: z.string(),
      step_type: z.string(),
      text_delta: z.string().optional(),
      tool_name: z.string().optional(),
      tool_info: z.object({ parameters: z.record(z.string(), z.unknown()).optional() }).optional()
    })
  }),
  z.object({
    event: z.literal("result"),
    result: z.object({
      status: z.string(),
      response: z.string().optional(),
      error: z.string().optional()
    })
  })
]);

type Event = z.infer<typeof EVENT>;
type Step = Extract<Event, { event: "step_update" }>["step_update"];
type Result = Extract<Event, { event: "result" }>["result"];

function resultSignals({ status, response, error }: Result) {
  if (status === "SUCCESS") {
    return [
      {
        kind: StreamSignalKind.RESULT,
        text: nonBlank(response ?? "")
      }
    ] satisfies readonly StreamSignal[];
  }

  return [
    {
      kind: StreamSignalKind.FAILURE,
      message: error ?? `Antigravity CLI ended with status ${status}`
    }
  ] satisfies readonly StreamSignal[];
}

/** `agy --input-format stream-json --output-format stream-json`. */
export function createAgyParser(activity: ToolActivity) {
  function stepSignals({ state, step_type: type, text_delta: text, tool_name: tool, tool_info: info }: Step) {
    if (type === "tool") {
      const isStarting = state === "ACTIVE" && tool !== undefined;
      return isStarting
        ? activity.toolCall({
            tool,
            input: info?.parameters,
            vocabulary: AGY_TOOLS
          })
        : ([] satisfies readonly StreamSignal[]);
    }

    const delta: readonly StreamSignal[] =
      text === undefined
        ? []
        : [
            {
              kind: StreamSignalKind.TEXT_DELTA,
              text
            }
          ];
    const isReplyDone = type === "agent_response" && state === "DONE";
    return isReplyDone ? [...delta, { kind: StreamSignalKind.BLOCK_END } satisfies StreamSignal] : delta;
  }

  return {
    parse(line) {
      const parsed = EVENT.safeParse(parseJson(line));
      if (!parsed.success) {
        return [];
      }

      const { data } = parsed;
      switch (data.event) {
        case "init": {
          const id = sessionId(data.conversation_id);
          return id === undefined
            ? []
            : [
                {
                  kind: StreamSignalKind.SESSION,
                  id
                }
              ];
        }
        case "step_update":
          return stepSignals(data.step_update);
        case "result":
          return resultSignals(data.result);
      }
    }
  } satisfies StreamParser;
}
