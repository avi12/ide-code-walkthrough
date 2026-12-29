import { KEY_PROVIDERS } from "@ide-code-walkthrough/shared";
import { createApiKeys } from "@ide-code-walkthrough/shared/host/secrets";
import { describe, expect, it } from "vitest";

import { createSettingsForm } from "@/jetbrains/src/settings/settings-form.ts";
import { IDLE_FORM_PORTS, valuesConfig } from "@/jetbrains/test/fakes.ts";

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
    ...IDLE_FORM_PORTS,
    preview: () =>
      Promise.resolve({
        kind: "failed" as const,
        reason: "offline"
      }),
    config: valuesConfig(values),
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

  it("takes a blank audio output for the system's default", async () => {
    const { form } = newForm();
    const key = "narration.outputDevice";
    expect(form.values().outputDevice).toBeUndefined();
    const chosen = await form.change({
      key,
      value: "Headphones (USB)"
    });
    expect(chosen.outputDevice).toBe("Headphones (USB)");
    const cleared = await form.change({
      key,
      value: ""
    });
    expect(cleared.outputDevice).toBeUndefined();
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
