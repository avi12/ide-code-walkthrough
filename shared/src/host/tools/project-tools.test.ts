import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { ProjectPath } from "@/shared/src/index.ts";

import { createProjectTools, globMatcher } from "./project-tools.ts";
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

const tools = createProjectTools({ files: fakeFiles });
function path(text: string) {
  return brand<ProjectPath>(text);
}

describe("the project tools", () => {
  it("lists a folder without skipped names", async () => {
    const result = await tools.run({
      kind: "list",
      directory: undefined
    });
    expect(result.text).toBe("README.md\nbin.dat\nsrc/");
  });

  it("reads numbered lines", async () => {
    const result = await tools.run({
      kind: "read",
      path: path("src/main.ts"),
      lines: undefined
    });
    expect(result.text).toBe("src/main.ts lines 1-2 of 2\n1| const a = 1;\n2| function main() {}");
  });

  it("refuses paths outside the project and inside skipped folders", async () => {
    expect(
      (
        await tools.run({
          kind: "read",
          path: path("../secret"),
          lines: undefined
        })
      ).text
    ).toContain("outside");
    const skipped = await tools.run({
      kind: "read",
      path: path("node_modules/dep/index.js"),
      lines: undefined
    });
    expect(skipped.text).toContain("skip");
  });

  it("says why a binary file is not shown", async () => {
    expect(
      (
        await tools.run({
          kind: "read",
          path: path("bin.dat"),
          lines: undefined
        })
      ).text
    ).toContain("binary");
  });

  it("searches by regex and glob", async () => {
    const found = await tools.run({
      kind: "search",
      pattern: "const \\w = \\d",
      glob: "*.ts"
    });
    expect(found.text).toBe("src/main.ts:1: const a = 1;\nsrc/util.ts:1: export const b = 2;");
    expect(
      (
        await tools.run({
          kind: "search",
          pattern: "zzz",
          glob: undefined
        })
      ).text
    ).toBe("No matches for zzz");
  });

  it("takes an invalid regex as plain text", async () => {
    expect(
      (
        await tools.run({
          kind: "search",
          pattern: "main(",
          glob: undefined
        })
      ).text
    ).toContain("function main()");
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
