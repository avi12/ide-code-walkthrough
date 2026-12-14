import { ToolCallKind } from "@/shared/src/agent/tools/tool-protocol.ts";
import type { ToolCall, ToolResult } from "@/shared/src/index.ts";
import { DEFAULT_TOOL_LIMITS } from "@/shared/src/node/index.ts";
import type { ToolLimits } from "@/shared/src/node/index.ts";
import { searchProgress } from "@/shared/src/search-progress.ts";

import type { ProjectFiles, ToolContext } from "./project-files.ts";
import { list, read } from "./project-reading.ts";
import { search } from "./project-search.ts";
import { cap } from "./tool-output.ts";

export { InsideKind } from "./project-files.ts";
export type { DirectoryEntry, ProjectFiles } from "./project-files.ts";
export { globMatcher } from "./project-search.ts";

async function runTool({ files, limits, call }: ToolContext & { call: ToolCall }) {
  switch (call.kind) {
    case ToolCallKind.LIST:
      return {
        call,
        progress: `Listing ${call.directory ?? "the project"}`,
        text: cap({
          text: await list({
            files,
            limits,
            directory: call.directory
          }),
          limits
        })
      } satisfies ToolResult;
    case ToolCallKind.READ:
      return {
        call,
        progress: `Reading ${call.path}`,
        text: cap({
          text: await read({
            files,
            limits,
            file: call.path,
            requested: call.lines
          }),
          limits
        })
      } satisfies ToolResult;
    case ToolCallKind.SEARCH:
      return {
        call,
        progress: searchProgress(call.pattern),
        text: cap({
          text: await search({
            files,
            limits,
            patternText: call.pattern,
            glob: call.glob
          }),
          limits
        })
      } satisfies ToolResult;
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
    run: (call: ToolCall) =>
      runTool({
        files,
        limits,
        call
      })
  };
}
