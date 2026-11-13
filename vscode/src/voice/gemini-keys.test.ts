import { describe, expect, it } from "vitest";

import { GEMINI_KEY_SECRET, GeminiKeys } from "./gemini-keys.ts";

const vaultOf = (initial: Record<string, string>) => {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get: (name: string) => Promise.resolve(data.get(name)),
    store: (name: string, value: string) => Promise.resolve(void data.set(name, value)),
    delete: (name: string) => Promise.resolve(void data.delete(name))
  };
};

describe("GeminiKeys", () => {
  it("prefers GEMINI_API_KEY over the stored key", async () => {
    const keys = new GeminiKeys(vaultOf({ [GEMINI_KEY_SECRET]: "stored" }), { GEMINI_API_KEY: " fromenv " });
    const found = await keys.lookup();
    expect(found).toMatchObject({
      kind: "found",
      source: "environment"
    });
    expect(found.kind === "found" && found.key.reveal()).toBe("fromenv");
  });

  it("falls back to secret storage, and reports missing when empty", async () => {
    const vault = vaultOf({});
    const keys = new GeminiKeys(vault, { GEMINI_API_KEY: "  " });
    expect(await keys.lookup()).toEqual({ kind: "missing" });
    await keys.set(" secret ");
    expect(vault.data.get(GEMINI_KEY_SECRET)).toBe("secret");
    const found = await keys.lookup();
    expect(found).toMatchObject({
      kind: "found",
      source: "secret-storage"
    });
    await keys.clear();
    expect(await keys.lookup()).toEqual({ kind: "missing" });
  });

  it("never prints the key", async () => {
    const found = await new GeminiKeys(vaultOf({}), { GEMINI_API_KEY: "top-secret" }).lookup();
    expect(JSON.stringify(found)).not.toContain("top-secret");
    expect(String(found.kind === "found" ? found.key : "")).not.toContain("top-secret");
  });
});
