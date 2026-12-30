import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { withFileLock } from "./file-lock.ts";

/** More than any system gives a process. */
const NOBODY = 2 ** 30;
const WORK_MS = 20;

describe("a lock the IDEs share", () => {
  let folder = "";
  let file = "";
  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "lock-"));
    file = path.join(folder, "home", "one.lock");
  });
  afterEach(() =>
    rm(folder, {
      recursive: true,
      force: true
    })
  );

  it("is held by one at a time, and given back after a failure too", async () => {
    const seen: string[] = [];
    async function work(name: string) {
      seen.push(name);
      await sleep(WORK_MS);
      seen.push(name);
      throw new Error(name);
    }
    const results = await Promise.allSettled(
      ["a", "b"].map(name =>
        withFileLock({
          file,
          run: () => work(name)
        })
      )
    );
    expect(results.map(({ status }) => status)).toEqual(["rejected", "rejected"]);
    expect(["aabb", "bbaa"]).toContain(seen.join(""));
    expect(await readdir(path.dirname(file))).toEqual([]);
  });

  it("is taken over from a process that ended without giving it back", async () => {
    await mkdir(path.dirname(file));
    await writeFile(file, String(NOBODY));
    expect(
      await withFileLock({
        file,
        run: () => Promise.resolve("mine")
      })
    ).toBe("mine");
  });

  it("is waited for no longer than is wanted", async () => {
    await withFileLock({
      file,
      async run() {
        const waiting = withFileLock({
          file,
          run: () => Promise.resolve(),
          signal: AbortSignal.timeout(WORK_MS)
        });
        await expect(waiting).rejects.toThrow();
      }
    });
  });
});
