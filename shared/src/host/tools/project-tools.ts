import { ToolCallKind } from "@/shared/src/agent/tools/tool-protocol.ts";
import type { ToolCall, ToolResult } from "@/shared/src/index.ts";
import { DEFAULT_TOOL_LIMITS } from "@/shared/src/node/index.ts";
import type { ToolLimits } from "@/shared/src/node/index.ts";
import { searchProgress } from "@/shared/src/search-progress.ts";

import type { ProjectFiles, ToolContext } from "./project-files.ts";
import { list, read } from "./project-reading.ts";
import { search } from "./project-search.ts";
import { cap } from "./tool-output.ts";

export type { DirectoryEntry, ProjectFiles } from "./project-files.ts";
export { globMatcher } from "./project-search.ts";

/** What the user is told while `call` runs, and what the model is answered. */
async function answer({ files, limits, call }: ToolContext & { call: ToolCall }) {
  switch (call.kind) {
    case ToolCallKind.LIST:
      return {
        progress: `Listing ${call.directory ?? "the project"}`,
        text: await list({
          files,
          limits,
          directory: call.directory
        })
      };
    case ToolCallKind.READ:
      return {
        progress: `Reading ${call.path}`,
        text: await read({
          files,
          limits,
          file: call.path,
          requested: call.lines
        })
      };
    case ToolCallKind.SEARCH:
      return {
        progress: searchProgress(call.pattern),
        text: await search({
          files,
          limits,
          patternText: call.pattern,
          glob: call.glob
        })
      };
  }
}

/** Runs the model's read-only tool calls inside the project: never outside it, never build output or binaries. */
export function createProjectTools({
  files,
  limits = DEFAULT_TOOL_LIMITS
}: {
  files: ProjectFiles;
  limits?: ToolLimits;
}) {
  return {
    async run(call: ToolCall) {
      const { progress, text } = await answer({
        files,
        limits,
        call
      });
      return {
        call,
        progress,
        text: cap({
          text,
          limits
        })
      } satisfies ToolResult;
    }
  };
}
