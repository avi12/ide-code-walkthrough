import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { ProjectPath, ToolCall } from "@/shared/src/index.ts";

import { globMatcher } from "./project-search.ts";
import { createProjectTools } from "./project-tools.ts";
import type { ProjectFiles } from "./project-tools.ts";

const FILES: Readonly<Record<string, string | Uint8Array>> = {
  "src/main.ts": "const a = 1;\nfunction main() {}\n",
  "src/util.ts": "export const b = 2;\n",
  "README.md": "# hi\n",
  "node_modules/dep/index.js": "main",
  "logo.png": "x",
  "bin.dat": new Uint8Array([1, 0, 2])
};

const fakeFiles: ProjectFiles = {
  list(path) {
    const prefix = path === "" ? "" : `${path}/`;
    const children = new Map<string, boolean>();
    for (const file of Object.keys(FILES)) {
      if (file.startsWith(prefix)) {
        const rest = file.slice(prefix.length);
        const [head = ""] = rest.split("/");
        children.set(head, rest.includes("/"));
      }
    }
    return Promise.resolve(
      children.size === 0
        ? undefined
        : [...children].map(([name, isDirectory]) => ({
            name,
            isDirectory
          }))
    );
  },
  read(path) {
    const content = FILES[path];
    return Promise.resolve(typeof content === "string" ? new TextEncoder().encode(content) : content);
  }
};

const tools = createProjectTools(fakeFiles);

async function answerTo(call: ToolCall) {
  const { text } = await tools.run(call);
  return text;
}

function read(file: string) {
  return answerTo({
    kind: "read",
    path: brand<ProjectPath>(file),
    lines: undefined
  });
}

function search({ pattern, glob }: { pattern: string; glob?: string }) {
  return answerTo({
    kind: "search",
    pattern,
    glob
  });
}

describe("the project tools", () => {
  it("lists a folder without skipped names", async () => {
    expect(
      await answerTo({
        kind: "list",
        directory: undefined
      })
    ).toBe("README.md\nbin.dat\nsrc/");
  });

  it("reads numbered lines", async () => {
    expect(await read("src/main.ts")).toBe("src/main.ts lines 1-2 of 2\n1| const a = 1;\n2| function main() {}");
  });

  it.each([
    ["../secret", "outside"],
    ["node_modules/dep/index.js", "skip"],
    ["bin.dat", "binary"]
  ])("says why %s is not shown", async (file, reason) => {
    expect(await read(file)).toContain(reason);
  });

  it("searches by regex and glob", async () => {
    expect(
      await search({
        pattern: "const \\w = \\d",
        glob: "*.ts"
      })
    ).toBe("src/main.ts:1: const a = 1;\nsrc/util.ts:1: export const b = 2;");
    expect(await search({ pattern: "zzz" })).toBe("No matches for zzz");
  });

  it("takes an invalid regex as plain text", async () => {
    expect(await search({ pattern: "main(" })).toContain("function main()");
  });
});

describe("globMatcher", () => {
  it("matches names without a slash and paths with one", () => {
    expect(globMatcher("*.ts")("src/a.ts")).toBe(true);
    expect(globMatcher("src/*.ts")("src/a.ts")).toBe(true);
    expect(globMatcher("src/*.ts")("src/x/a.ts")).toBe(false);
    expect(globMatcher("**/a.ts")("a.ts")).toBe(true);
  });
});
