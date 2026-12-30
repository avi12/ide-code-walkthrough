import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import operatingSystem from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { describe, expect, it, vi } from "vitest";

import { IS_WINDOWS } from "@/shared/src/host/os-audio/system/platform.ts";

import type { SearchEnvironment } from "./executable-locator.ts";
import { createLocator } from "./program-search.ts";
import { createProgramWatch } from "./program-watch.ts";

const EXECUTABLE_MODE = 0o755;
const ASKING_MS = 20;
/** Several times the asking and the settling. */
const QUIET_MS = 200;
const POLLING = {
  interval: 20,
  timeout: 10_000
};

function programIn(folder: string) {
  return path.join(folder, IS_WINDOWS ? "claude.exe" : "claude");
}

function write(file: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, "", { mode: EXECUTABLE_MODE });
}

function remove(target: string) {
  rmSync(target, {
    recursive: true,
    force: true
  });
}

/** Points `link` at a folder, as a version manager does; a junction, which Windows lets everybody make. */
function linkTo({ link, folder }: { link: string; folder: string }) {
  remove(link);
  symlinkSync(folder, link, "junction");
}

/**
 * Follows folders of a test the way the registry does: arming anew and looking each time it is told. `seen` is what the
 * last of those looks found, so it says nothing of a change that nobody told of.
 */
async function follow({
  folders = [],
  packageRoots = [],
  files = []
}: {
  folders?: readonly string[];
  packageRoots?: readonly string[];
  files?: readonly string[];
}) {
  const environment = {
    isWindows: IS_WINDOWS,
    directories: folders,
    packageRoots
  } satisfies SearchEnvironment;
  const state: {
    told: number;
    seen: string | undefined;
  } = {
    told: 0,
    seen: undefined
  };
  const watched = createProgramWatch({
    intervalMs: ASKING_MS,
    settleMs: ASKING_MS,
    environment: () => Promise.resolve(environment),
    onTouched() {
      void look().then(() => {
        state.told += 1;
      });
    }
  });

  async function look() {
    await watched.arm({
      programs: ["claude"],
      files
    });
    state.seen = createLocator({ environment })("claude");
  }

  await look();
  return {
    state,
    stop: watched.stop,
    /** Makes a change, and waits for the look it brings. */
    async told(change: () => void) {
      const before = state.told;
      change();
      await vi.waitFor(() => {
        expect(state.told).toBeGreaterThan(before);
      }, POLLING);
    }
  };
}

/** Runs a test in a folder of its own, so they can all wait at the same time. */
async function inFolder(run: (place: (...names: readonly string[]) => string) => Promise<void>) {
  const root = mkdtempSync(path.join(operatingSystem.tmpdir(), "program-watch-"));
  try {
    await run((...names) => path.join(root, ...names));
  } finally {
    remove(root);
  }
}

describe.concurrent("createProgramWatch", () => {
  it("tells of a program installed into a folder of the search, and removed from it", () =>
    inFolder(async place => {
      const program = programIn(place("bin"));
      mkdirSync(place("bin"));
      const { state, told, stop } = await follow({ folders: [place("bin")] });
      expect(state.seen).toBeUndefined();

      await told(() => write(program));
      expect(state.seen).toBe(program);

      await told(() => remove(program));
      expect(state.seen).toBeUndefined();
      stop();
    }));

  it("tells of a program in folders that were not there, removed with them, and there again", () =>
    inFolder(async place => {
      const program = programIn(place("tool", "bin"));
      const { state, told, stop } = await follow({ folders: [place("tool", "bin")] });

      await told(() => write(program));
      expect(state.seen).toBe(program);

      await told(() => remove(place("tool")));
      expect(state.seen).toBeUndefined();

      await told(() => write(program));
      expect(state.seen).toBe(program);
      stop();
    }));

  it("follows a link to another folder, and a folder put in the place of another", () =>
    inFolder(async place => {
      const link = place("current");
      write(place("v1", "other"));
      write(programIn(place("v2")));
      linkTo({
        link,
        folder: place("v1")
      });
      const { state, told, stop } = await follow({ folders: [link] });
      expect(state.seen).toBeUndefined();

      await told(() =>
        linkTo({
          link,
          folder: place("v2")
        })
      );
      expect(state.seen).toBe(programIn(link));

      await told(() => remove(programIn(place("v2"))));
      expect(state.seen).toBeUndefined();

      write(programIn(place("next")));
      await told(() => {
        remove(link);
        renameSync(place("next"), link);
      });
      expect(state.seen).toBe(programIn(link));
      stop();
    }));

  it("keeps no folder from being renamed, nor one above it", () =>
    inFolder(async place => {
      const program = programIn(place("sdk", "bin"));
      write(program);
      const { state, told, stop } = await follow({ folders: [place("sdk", "bin")] });
      expect(state.seen).toBe(program);

      await told(() => renameSync(place("sdk"), place("sdk-old")));
      expect(state.seen).toBeUndefined();
      stop();
    }));

  it("tells of a package's folder, and of the program that is put into it later", () =>
    inFolder(async place => {
      const folder = place("Packages", "Anthropic.ClaudeCode_Source");
      const program = programIn(folder);
      mkdirSync(place("Packages"));
      const { state, told, stop } = await follow({ packageRoots: [place("Packages")] });

      await told(() => mkdirSync(folder));
      expect(state.seen).toBeUndefined();

      await told(() => write(program));
      expect(state.seen).toBe(program);
      stop();
    }));

  it("tells of a file that lists agents: written for the first time, changed and removed", () =>
    inFolder(async place => {
      const list = place("settings", "acp.json");
      const { state, told, stop } = await follow({ files: [list] });

      await told(() => write(list));
      await told(() => writeFileSync(list, "{}"));
      await told(() => remove(list));

      expect(state.told).toBe(3);
      stop();
    }));

  it("tells of nothing while nothing changes there, and of nothing once it stopped", () =>
    inFolder(async place => {
      mkdirSync(place("bin"));
      const { state, stop } = await follow({
        folders: [place("bin"), place("tool", "bin")],
        files: [place("settings", "acp.json")]
      });

      write(place("other", "acp.json"));
      await wait(QUIET_MS);
      expect(state.told).toBe(0);

      write(programIn(place("bin")));
      stop();
      await wait(QUIET_MS);
      expect(state.told).toBe(0);
    }));
});
