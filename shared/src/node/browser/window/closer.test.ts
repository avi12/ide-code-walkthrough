import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { parseJson } from "@/shared/src/agent/tools/json.ts";

import { closerArgs } from "./closer.ts";

const LOAD = "--load-extension=";

describe("the extension that closes the sign-in window", () => {
  let folder = "";
  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "closer-"));
  });
  afterEach(() =>
    rm(folder, {
      recursive: true,
      force: true
    })
  );

  async function extensionFor(signedInUrl: string) {
    const args = await closerArgs({
      folder,
      signedInUrl
    });
    return args.find(arg => arg.startsWith(LOAD))?.slice(LOAD.length) ?? "";
  }

  it("sees only the site signed in to", async () => {
    const extension = await extensionFor("https://site.example/callback?code=");
    expect(parseJson(await readFile(path.join(extension, "manifest.json"), "utf8"))).toMatchObject({
      permissions: ["webRequest"],
      host_permissions: ["https://site.example/*"]
    });
    expect(await readFile(path.join(extension, "background.js"), "utf8")).toContain(
      '"https://site.example/callback?code="'
    );
  });

  it("is another extension for another address, so the browser runs no script it remembers", async () => {
    const first = await extensionFor("https://site.example/new");
    expect(await extensionFor("https://site.example/new")).toBe(first);
    expect(await extensionFor("https://site.example/app")).not.toBe(first);
  });
});
