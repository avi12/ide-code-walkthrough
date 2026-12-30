import { ToolCallKind } from "@/shared/src/agent/tools/tool-protocol.ts";
import type { ToolCall, ToolResult } from "@/shared/src/index.ts";
import { searchProgress } from "@/shared/src/search-progress.ts";

import type { ProjectFiles } from "./project-files.ts";
import { list, read } from "./project-reading.ts";
import { search } from "./project-search.ts";
import { cap } from "./tool-output.ts";

export type { DirectoryEntry, ProjectFiles } from "./project-files.ts";

/** What the user is told while `call` runs, and what the model is answered. */
async function answer({ files, call }: { files: ProjectFiles; call: ToolCall }) {
  switch (call.kind) {
    case ToolCallKind.LIST:
      return {
        progress: `Listing ${call.directory ?? "the project"}`,
        text: await list({
          files,
          directory: call.directory
        })
      };
    case ToolCallKind.READ:
      return {
        progress: `Reading ${call.path}`,
        text: await read({
          files,
          file: call.path,
          requested: call.lines
        })
      };
    case ToolCallKind.SEARCH:
      return {
        progress: searchProgress(call.pattern),
        text: await search({
          files,
          patternText: call.pattern,
          glob: call.glob
        })
      };
  }
}

/** Runs the model's read-only tool calls inside the project: never outside it, never build output or binaries. */
export function createProjectTools(files: ProjectFiles) {
  return {
    async run(call: ToolCall) {
      const { progress, text } = await answer({
        files,
        call
      });
      return {
        call,
        progress,
        text: cap(text)
      } satisfies ToolResult;
    }
  };
}
