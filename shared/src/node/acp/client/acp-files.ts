import path from "node:path";

import { fail, ok } from "@/shared/src/brand.ts";
import type { Result } from "@/shared/src/brand.ts";
import type { ProjectScope } from "@/shared/src/node/project-scope.ts";
import { FileTextKind, ResolvedPathKind } from "@/shared/src/node/project-scope.ts";
import { projectPath } from "@/shared/src/walkthrough/model/brands.ts";

/** What the client serves to an agent's `fs/read_text_file`, or why not: `line` is 1-based, both are optional. */
export type AcpFileReader = (request: {
  path: string;
  line: number | undefined;
  limit: number | undefined;
}) => Result<string>;

/** Reads only what the walkthrough's own read-only tools may: inside the project, no build output or binaries. */
export function scopedFileReader(scope: ProjectScope) {
  return (({ path: requested, line, limit }) => {
    const relative = projectPath(path.relative(scope.root, path.resolve(scope.root, requested)));
    if (relative === undefined) {
      return fail(`${requested} is outside the project`);
    }

    const resolved = scope.resolve(relative);
    if (resolved.kind === ResolvedPathKind.REFUSED) {
      return fail(resolved.reason);
    }

    const text = scope.readText(resolved.path);
    if (text.kind === FileTextKind.UNREADABLE) {
      return fail(`${requested} is ${text.reason}`);
    }

    const from = Math.max((line ?? 1) - 1, 0);
    const lines = text.lines.slice(from, limit === undefined ? undefined : from + limit);
    return ok(lines.join("\n"));
  }) satisfies AcpFileReader;
}
