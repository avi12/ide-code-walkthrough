import { mkdtemp, rm } from "node:fs/promises";
import operatingSystem from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createLogoStore } from "./logo-store.ts";
import { brandLogoUrl, GENERIC_LOGO_URL } from "./sources.ts";

afterEach(() => vi.unstubAllGlobals());

describe("LogoStore", () => {
  it("keeps an address with nothing at it as having no logo, rather than still looking", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      url === GENERIC_LOGO_URL ? new Response("<svg></svg>") : new Response("", { status: 404 })
    );
    const folder = await mkdtemp(path.join(operatingSystem.tmpdir(), "logos-"));
    const store = createLogoStore({
      file: path.join(folder, "logos.json"),
      onArrival() {}
    });
    const url = brandLogoUrl("nobody");
    expect(store.get(url)).toBeUndefined();
    await vi.waitFor(() => expect(store.get(url)).toBeNull());
    await rm(folder, {
      recursive: true,
      force: true,
      maxRetries: 5
    });
  });
});
