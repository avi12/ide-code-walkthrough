import { mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { createSealedStore } from "./sealed-store.ts";

const readProtectedFile = vi.fn((file: string) => readFile(file, "utf8"));
const writeProtectedFile = vi.fn(({ file, text }: { file: string; text: string }) => writeFile(file, text));

// The seal itself is the system's own; here a file is left as it is written
vi.mock("./protected-file.ts", () => ({
  readProtectedFile: (file: string) => readProtectedFile(file),
  writeProtectedFile: (request: { file: string; text: string }) => writeProtectedFile(request)
}));

describe("a sealed store", () => {
  let folder = "";
  let file = "";
  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "sealed-"));
    file = path.join(folder, "secret");
    readProtectedFile.mockClear();
  });
  afterEach(() =>
    rm(folder, {
      recursive: true,
      force: true
    })
  );

  function store() {
    return createSealedStore({
      file,
      schema: z.string()
    });
  }

  it("unseals its file once while it is untouched", async () => {
    await store().save("abc");
    const other = store();
    expect(await other.load()).toBe("abc");
    expect(await other.load()).toBe("abc");
    expect(readProtectedFile).toHaveBeenCalledTimes(1);
  });

  it("goes on in memory where a secret cannot be sealed, and forgets it when told to", async () => {
    await store().save("old");
    const sealed = store();
    writeProtectedFile.mockRejectedValueOnce(new Error("no safe place"));
    await sealed.save("abc");
    expect(await sealed.load()).toBe("abc");
    await sealed.forget();
    expect(await sealed.load()).toBeUndefined();
  });

  it("follows what another process saves and forgets", async () => {
    const [first, second] = [store(), store()];
    await first.save("abc");
    await second.save("def");
    // Two writes within the clock's step would look like one
    await utimes(file, new Date(), new Date(Date.now() + 1000));
    expect(await first.load()).toBe("def");
    await second.forget();
    expect(await first.load()).toBeUndefined();
  });
});
