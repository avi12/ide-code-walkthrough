import { requireApiProvider } from "@ide-code-walkthrough/shared";
import { describe, expect, it } from "vitest";

import { ApiKeys, secretNameOf } from "./api-keys.ts";

function vaultOf(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return {
    get: (name: string) => Promise.resolve(data.get(name)),
    store: (name: string, value: string) => Promise.resolve(void data.set(name, value)),
    delete: (name: string) => Promise.resolve(void data.delete(name))
  };
}

const provider = requireApiProvider("anthropic-api");

describe("ApiKeys", () => {
  it("prefers the environment variable over the stored key", async () => {
    const vault = vaultOf({ [secretNameOf(provider.id)]: "stored" });
    const keys = new ApiKeys(vault, { [provider.keyVariable ?? ""]: " fromenv " });
    expect(await keys.keyFor(provider)).toBe("fromenv");
    expect(await keys.sourceOf(provider)).toBe("environment");
  });

  it("falls back to the vault, and reports none when empty", async () => {
    const keys = new ApiKeys(vaultOf({}), {});
    expect(await keys.sourceOf(provider)).toBe("none");
    await keys.set({
      provider,
      key: " secret "
    });
    expect(await keys.keyFor(provider)).toBe("secret");
    expect(await keys.sourceOf(provider)).toBe("secret-storage");
    await keys.clear(provider);
    expect(await keys.keyFor(provider)).toBeUndefined();
  });
});
