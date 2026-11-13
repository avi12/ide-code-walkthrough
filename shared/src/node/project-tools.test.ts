import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import operatingSystem from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ToolCall } from "@/shared/src/agent/tool-protocol.ts";
import { brand } from "@/shared/src/brand.ts";
import type { ProjectPath } from "@/shared/src/model.ts";
import { projectPath as brandProjectPath, lineRange } from "@/shared/src/walkthrough/brands.ts";

import { globToRegExp } from "./glob.ts";
import type { ToolLimits } from "./project-tools.ts";
import { createProjectTools, DEFAULT_TOOL_LIMITS } from "./project-tools.ts";

const MAX_LINE = 2_147_483_647;

function projectPath(text: string) {
  const result = brandProjectPath(text);
  if (result === undefined) {
    throw new Error(`Not a project path: ${text}`);
  }

  return result;
}

function read({ file, start, end }: { file: string; start?: number; end?: number }) {
  return {
    kind: "read",
    path: projectPath(file),
    lines:
      start === undefined || end === undefined
        ? undefined
        : lineRange({
            start,
            end
          })
  } satisfies ToolCall;
}

describe("project tools", () => {
  let root = "";

  beforeEach(() => {
    root = mkdtempSync(path.join(operatingSystem.tmpdir(), "tools-"));
  });

  afterEach(() => {
    rmSync(root, {
      recursive: true,
      force: true
    });
  });

  function tools(limits: Partial<ToolLimits> = {}) {
    mkdirSync(path.join(root, "src"), { recursive: true });
    writeFileSync(
      path.join(root, "src/Main.kt"),
      `${Array.from({ length: 10 }, (_, index) => `line ${index + 1}`).join("\n")}\n`
    );
    writeFileSync(path.join(root, "src/Api.kt"), "fun call() = fetch()\n");
    mkdirSync(path.join(root, "node_modules/lib"), { recursive: true });
    writeFileSync(path.join(root, "node_modules/lib/index.js"), "fetch()\n");
    mkdirSync(path.join(root, ".git"), { recursive: true });
    writeFileSync(path.join(root, "logo.png"), Uint8Array.of(1, 0, 2));
    writeFileSync(path.join(root, "data.txt"), Uint8Array.of(65, 0, 66));
    return createProjectTools({
      rootPath: root,
      limits: {
        ...DEFAULT_TOOL_LIMITS,
        ...limits
      }
    });
  }

  it("lists a folder without dependencies, vcs folders or binaries", () => {
    const result = tools().run({
      kind: "list",
      directory: undefined
    });
    expect(result.text).toBe("data.txt\nsrc/");
    expect(result.progress).toBe("Listing the project");
  });

  it("reads a range with line numbers and says how to read on", () => {
    const result = tools({ maxReadLines: 3 }).run(
      read({
        file: "src/Main.kt",
        start: 4,
        end: 9
      })
    );
    expect(result.progress).toBe("Reading src/Main.kt");
    expect(result.text).toBe(
      "src/Main.kt lines 4-6 of 10\n4| line 4\n5| line 5\n6| line 6\n… (10 lines in all; read from line 7 for more)"
    );
  });

  it("a range past the end is clamped to the file", () => {
    expect(
      tools().run(
        read({
          file: "src/Main.kt",
          start: 9,
          end: MAX_LINE
        })
      ).text
    ).toBe("src/Main.kt lines 9-10 of 10\n9| line 9\n10| line 10");
  });

  it("refuses paths outside the project, in skipped folders and binary files", () => {
    const project = tools();
    const outside = path.join(operatingSystem.tmpdir(), `outside-${Date.now()}.txt`);
    writeFileSync(outside, "secret");
    try {
      const escaping = path.relative(root, outside).replaceAll("\\", "/");
      const refusal = project.run({
        kind: "read",
        path: brand<ProjectPath>(escaping),
        lines: undefined
      });
      expect(refusal.text).toContain("outside the project");
    } finally {
      rmSync(outside, { force: true });
    }
    expect(project.run(read({ file: "node_modules/lib/index.js" })).text).toContain("skip");
    expect(project.run(read({ file: "data.txt" })).text).toContain("binary");
    expect(project.run(read({ file: "src/Nope.kt" })).text).toContain("does not exist");
  });

  it("searches contents, skipping dependencies, narrowed by a glob", () => {
    const project = tools();
    const result = project.run({
      kind: "search",
      pattern: "fetch\\(",
      glob: undefined
    });
    expect(result.text).toBe("src/Api.kt:1: fun call() = fetch()");
    expect(result.progress).toBe("Searching for fetch\\(");
    expect(
      project.run({
        kind: "search",
        pattern: "line",
        glob: "*.js"
      }).text
    ).toBe("No matches for line");
    expect(
      project.run({
        kind: "search",
        pattern: "line",
        glob: "src/*.kt"
      }).text
    ).toContain("src/Main.kt:1: line 1");
  });

  it("an invalid regular expression is searched as plain text", () => {
    const result = tools().run({
      kind: "search",
      pattern: "fetch(",
      glob: undefined
    });
    expect(result.text.startsWith("No matches")).toBe(false);
  });

  it("results are capped", () => {
    const result = tools({ maxResultLength: 20 }).run(read({ file: "src/Main.kt" }));
    expect(result.text.endsWith("(cut to 20 characters)")).toBe(true);
  });
});

describe("glob", () => {
  it("matches names, one path segment and any depth", () => {
    function matches({ glob, text }: { glob: string; text: string }) {
      return globToRegExp(glob)?.test(text) === true;
    }
    expect(
      matches({
        glob: "*.kt",
        text: "Main.kt"
      })
    ).toBe(true);
    expect(
      matches({
        glob: "*.kt",
        text: "src/Main.kt"
      })
    ).toBe(false);
    expect(
      matches({
        glob: "src/*.kt",
        text: "src/Main.kt"
      })
    ).toBe(true);
    expect(
      matches({
        glob: "**/*.kt",
        text: "a/b/Main.kt"
      })
    ).toBe(true);
    expect(
      matches({
        glob: "*.{kt,ts}",
        text: "x.ts"
      })
    ).toBe(true);
    expect(
      matches({
        glob: "?.kt",
        text: "a.kt"
      })
    ).toBe(true);
    expect(globToRegExp("[abc")).toBeUndefined();
  });
});
