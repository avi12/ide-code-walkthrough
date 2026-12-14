import { describe, expect, it } from "vitest";

import { createApiKeys, secretNameOf } from "@/shared/src/host/secrets/api-keys.ts";
import { requireApiProvider } from "@/shared/src/index.ts";

function vaultOf(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return {
    get: (name: string) => Promise.resolve(data.get(name)),
    async store(name: string, value: string) {
      data.set(name, value);
    },
    async delete(name: string) {
      data.delete(name);
    }
  };
}

const provider = requireApiProvider("anthropic-api");

describe("ApiKeys", () => {
  it("prefers the environment variable over the stored key", async () => {
    const vault = vaultOf({ [secretNameOf(provider.id)]: "stored" });
    const keys = createApiKeys({
      vault,
      environment: {
        [provider.keyVariable ?? ""]: " fromenv "
      }
    });
    expect(await keys.keyFor(provider)).toBe("fromenv");
    expect(await keys.sourceOf(provider)).toBe("environment");
  });

  it("falls back to the vault, and reports none when empty", async () => {
    const keys = createApiKeys({
      vault: vaultOf({}),
      environment: {}
    });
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
