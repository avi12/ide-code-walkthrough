import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import operatingSystem from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { IS_WINDOWS } from "@/shared/src/host/os-audio/system/platform.ts";

import { createLocator } from "./program-search.ts";

const EXECUTABLE_MODE = 0o755;
/** A folder whose files can be started but not listed. */
const UNLISTABLE_MODE = 0o311;

let root = "";

beforeEach(() => {
  root = mkdtempSync(path.join(operatingSystem.tmpdir(), "program-search-"));
});

afterEach(() => {
  rmSync(root, {
    recursive: true,
    force: true
  });
});

function install({ folder, name }: { folder: string; name: string }) {
  const file = path.join(root, folder, IS_WINDOWS ? `${name}.exe` : name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, "", { mode: EXECUTABLE_MODE });
  return file;
}

function locator() {
  return createLocator({
    environment: {
      isWindows: IS_WINDOWS,
      directories: [path.join(root, "missing"), path.join(root, "first"), path.join(root, "second")],
      packageRoots: [path.join(root, "Packages")]
    }
  });
}

describe("createLocator", () => {
  it("finds programs in the folders and in a package's own, the first folder first", () => {
    const first = install({
      folder: "first",
      name: "claude"
    });
    install({
      folder: "second",
      name: "claude"
    });
    const second = install({
      folder: "second",
      name: "codex"
    });
    const packaged = install({
      folder: "Packages/GitHub.Copilot_Source",
      name: "copilot"
    });

    const locate = locator();

    expect([locate("claude"), locate("codex"), locate("copilot"), locate("opencode")]).toEqual([
      first,
      second,
      packaged,
      undefined
    ]);
  });

  it("takes no folder for a program of its name", () => {
    mkdirSync(path.join(root, "first", IS_WINDOWS ? "claude.exe" : "claude"), { recursive: true });

    expect(locator()("claude")).toBeUndefined();
  });

  it.skipIf(IS_WINDOWS)("finds a program in a folder that may not be listed", () => {
    const file = install({
      folder: "first",
      name: "claude"
    });
    chmodSync(path.dirname(file), UNLISTABLE_MODE);

    expect(locator()("claude")).toBe(file);

    chmodSync(path.dirname(file), EXECUTABLE_MODE);
  });
});
