import { createApiKeys } from "@ide-code-walkthrough/shared/host/secrets";
import { describe, expect, it } from "vitest";

import { createSettingsForm, KEY_PROVIDERS } from "@/jetbrains/src/settings/settings-form.ts";

function newForm(values: Record<string, unknown> = {}) {
  const stored = new Map<string, string>();
  const vault = {
    get: (name: string) => Promise.resolve(stored.get(name)),
    store(name: string, value: string) {
      stored.set(name, value);
      return Promise.resolve();
    },
    delete(name: string) {
      stored.delete(name);
      return Promise.resolve();
    }
  };
  const changes: string[] = [];
  const apiKeys = createApiKeys({
    vault,
    environment: {}
  });
  const form = createSettingsForm({
    voices: () =>
      Promise.resolve({
        voices: [],
        unavailable: []
      }),
    signInToVoices: () => Promise.resolve({ kind: "signedIn" }),
    offeredAgents: () => Promise.resolve([]),
    agentIcon: () => undefined,
    logosLoaded: () => Promise.resolve(),
    onLogosChange: () => () => {},
    registryAgents: () => Promise.resolve([]),
    installAgent: () => Promise.resolve(),
    addedAgents: {
      names: () => [],
      remove: () => Promise.resolve()
    },
    preview: () =>
      Promise.resolve({
        kind: "failed" as const,
        message: "offline"
      }),
    config: {
      reader: {
        get: key => values[key]
      },
      writer: {
        update(key, value) {
          values[key] = value;
          return Promise.resolve();
        }
      }
    },
    apiKeys: () => apiKeys,
    onKeysChanged() {
      changes.push("keys");
      return Promise.resolve();
    }
  });
  return {
    form,
    stored,
    changes
  };
}

describe("createSettingsForm", () => {
  it("reads the defaults of an empty document", () => {
    expect(newForm().form.values()).toMatchObject({
      isNarrationEnabled: true,
      isNarrationAutoPlay: false,
      narrationRate: 0,
      micMode: "voiceTyping",
      isPadeReplyEnabled: true
    });
  });

  it("saves a change and reads it back, clamping a rate that is out of range", async () => {
    const { form } = newForm();
    expect(
      (
        await form.change({
          key: "narration.autoPlay",
          value: true
        })
      ).isNarrationAutoPlay
    ).toBe(true);
    expect(
      (
        await form.change({
          key: "narration.rate",
          value: 500
        })
      ).narrationRate
    ).toBe(100);
    expect(
      (
        await form.change({
          key: "micMode",
          value: "nonsense"
        })
      ).micMode
    ).toBe("voiceTyping");
  });

  it("keeps an API key in the vault and refreshes the agents, and forgets it again", async () => {
    const { form, stored, changes } = newForm();
    const provider = KEY_PROVIDERS[0];
    if (provider === undefined) {
      throw new Error("No provider takes a key");
    }

    await form.saveApiKey({
      providerId: provider.id,
      key: "  sk-123  "
    });
    expect([...stored.values()]).toEqual(["sk-123"]);
    await form.clearApiKey(provider.id);
    expect(stored.size).toBe(0);
    expect(changes).toEqual(["keys", "keys"]);
  });

  it("ignores a blank key and an unknown provider", async () => {
    const { form, stored, changes } = newForm();
    await form.saveApiKey({
      providerId: KEY_PROVIDERS[0]?.id ?? "",
      key: "   "
    });
    await form.saveApiKey({
      providerId: "nope",
      key: "x"
    });
    expect(stored.size).toBe(0);
    expect(changes).toEqual([]);
  });
});
