import { afterEach, describe, expect, it, vi } from "vitest";

import { downloadBytes } from "./download.ts";

const FAST = {
  attempts: 3,
  baseDelayMs: 1,
  maxDelayMs: 2
};

afterEach(() => vi.unstubAllGlobals());

describe("downloadBytes", () => {
  it("tries again after a drop", async () => {
    const fetched = vi.fn(() =>
      fetched.mock.calls.length === 1
        ? Promise.reject(new TypeError("fetch failed"))
        : Promise.resolve(new Response("ab"))
    );
    vi.stubGlobal("fetch", fetched);
    const bytes = await downloadBytes({
      url: "https://example.test/a.zip",
      policy: FAST
    });
    expect(bytes.toString()).toBe("ab");
  });

  it("stops for a caller who had already stopped", async () => {
    vi.stubGlobal("fetch", (_url: string, { signal }: { signal: AbortSignal }) =>
      signal.aborted ? Promise.reject(new Error("aborted")) : Promise.resolve(new Response("ab"))
    );
    await expect(
      downloadBytes({
        url: "https://example.test/a.zip",
        policy: FAST,
        signal: AbortSignal.abort()
      })
    ).rejects.toThrow("cancelled");
  });

  it("does not ask again for what is not there", async () => {
    const fetched = vi.fn(() => Promise.resolve(new Response("", { status: 404 })));
    vi.stubGlobal("fetch", fetched);
    await expect(
      downloadBytes({
        url: "https://example.test/a.zip",
        policy: FAST
      })
    ).rejects.toThrow("404");
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
