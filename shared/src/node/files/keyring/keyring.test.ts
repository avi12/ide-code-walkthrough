import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { IS_WINDOWS } from "@/shared/src/host/os-audio/system/platform.ts";
import { OWNER_ONLY } from "@/shared/src/node/files/owner-file.ts";
import { ToolFailure } from "@/shared/src/node/run-tool.ts";
import type { runTool } from "@/shared/src/node/run-tool.ts";

import { createKeyFile } from "./keyring.ts";
import { createLinuxKeyring } from "./linux-keyring.ts";
import { createWindowsKeyring } from "./system-keyrings.ts";

const PERMISSION_BITS = 0o777;
const SECRET = "c2VjcmV0";
const POWERSHELL_TIMEOUT_MS = 30_000;

let folder = "";
let file = "";
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "key-"));
  file = path.join(folder, "home", "key");
});
afterEach(() =>
  rm(folder, {
    recursive: true,
    force: true
  })
);

describe("a file for the key", () => {
  it("is this user's alone, and nothing is left beside it", async () => {
    const keyFile = createKeyFile(file);
    expect(await keyFile.find()).toBeUndefined();
    await keyFile.store("first");
    await keyFile.store(SECRET);
    expect(await keyFile.find()).toBe(SECRET);
    expect(await readdir(path.dirname(file))).toEqual(["key"]);

    if (!IS_WINDOWS) {
      expect((await stat(file)).mode & PERMISSION_BITS).toBe(OWNER_ONLY);
    }
  });

  it("does not say there is none when it only could not be read", async () => {
    await mkdir(file, { recursive: true });
    await expect(createKeyFile(file).find()).rejects.toThrow();
  });
});

/** What `secret-tool` was seen to do with GNOME's keyring, and where there is none. */
const Desktop = {
  WITH_KEYRING: "with a keyring",
  LOCKED: "locked",
  WITHOUT_KEYRING: "without a keyring",
  WITHOUT_TOOL: "without the tool",
  SILENT: "silent"
} as const;
type Desktop = (typeof Desktop)[keyof typeof Desktop];

function toolFailure({ message, code }: { message: string; code: string | number }) {
  return new ToolFailure({
    message,
    cause: Object.assign(new Error(message), { code })
  });
}

function fakeDesktop(first: Desktop) {
  const kept: string[] = [];
  let desktop = first;
  const run = (({ args: [command] = [], input = "" }) => {
    switch (desktop) {
      case Desktop.WITHOUT_TOOL:
        return Promise.reject(
          toolFailure({
            message: "spawn secret-tool ENOENT",
            code: "ENOENT"
          })
        );
      case Desktop.WITHOUT_KEYRING:
        return Promise.reject(
          toolFailure({
            message: "secret-tool: The name org.freedesktop.secrets was not provided by any .service files",
            code: 1
          })
        );
      case Desktop.SILENT:
        return Promise.reject(
          toolFailure({
            message: "secret-tool: Timeout was reached",
            code: 1
          })
        );
      default:
    }

    if (command === "search") {
      return Promise.resolve(kept.length === 0 ? "" : "[/1]\nlabel = Code Walkthrough\n");
    }

    if (desktop === Desktop.LOCKED) {
      return Promise.reject(
        toolFailure({
          message: "secret-tool: Cannot create an item in a locked collection",
          code: 1
        })
      );
    }

    if (command === "store") {
      kept.unshift(input);
      return Promise.resolve("");
    }

    return Promise.resolve(kept[0] ?? "");
  }) satisfies typeof runTool;
  return {
    kept,
    become(next: Desktop) {
      desktop = next;
    },
    keyring: createLinuxKeyring({
      keyFile: createKeyFile(file),
      run
    })
  };
}

describe("the keyring of a Linux desktop", () => {
  it("keeps the secret alone where it is", async () => {
    const { keyring, kept } = fakeDesktop(Desktop.WITH_KEYRING);
    expect(await keyring.find()).toBeUndefined();
    await keyring.store(SECRET);
    expect(kept).toEqual([SECRET]);
    expect(await keyring.find()).toBe(SECRET);
    await expect(stat(file)).rejects.toThrow("ENOENT");
  });

  it.each([Desktop.WITHOUT_KEYRING, Desktop.WITHOUT_TOOL])(
    "leaves it to a file of the user's own on one %s, for good",
    async desktop => {
      const { keyring, kept, become } = fakeDesktop(desktop);
      expect(await keyring.find()).toBeUndefined();
      await keyring.store(SECRET);
      expect(await keyring.find()).toBe(SECRET);
      kept.push("another");
      become(Desktop.WITH_KEYRING);
      expect(await keyring.find()).toBe(SECRET);
    }
  );

  it.each([Desktop.LOCKED, Desktop.SILENT])(
    "neither forgets a secret nor writes a file while it is %s",
    async desktop => {
      const { keyring, become } = fakeDesktop(Desktop.WITH_KEYRING);
      await keyring.store(SECRET);
      become(desktop);
      await expect(keyring.find()).rejects.toThrow("secret-tool");
      await expect(keyring.store("another")).rejects.toThrow("secret-tool");
      await expect(stat(file)).rejects.toThrow("ENOENT");
      become(Desktop.WITH_KEYRING);
      expect(await keyring.find()).toBe(SECRET);
    }
  );

  it("takes the place of a file it can do without", async () => {
    await createKeyFile(file).store("damaged");
    const { keyring } = fakeDesktop(Desktop.WITH_KEYRING);
    await keyring.store(SECRET);
    expect(await keyring.find()).toBe(SECRET);
    await expect(stat(file)).rejects.toThrow("ENOENT");
  });
});

describe.runIf(IS_WINDOWS)("the keyring of Windows", () => {
  it(
    "seals the secret in its file, and has none where that was damaged",
    async () => {
      const keyring = createWindowsKeyring(createKeyFile(file));
      expect(await keyring.find()).toBeUndefined();
      await keyring.store(SECRET);
      expect(await readFile(file, "utf8")).not.toContain(SECRET);
      expect(await keyring.find()).toBe(SECRET);

      for (const damaged of ["", "no base64!", "AAAA"]) {
        await writeFile(file, damaged);
        expect(await keyring.find()).toBeUndefined();
      }
    },
    POWERSHELL_TIMEOUT_MS
  );
});
