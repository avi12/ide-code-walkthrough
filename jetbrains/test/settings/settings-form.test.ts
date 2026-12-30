import { KEY_PROVIDERS } from "@ide-code-walkthrough/shared";
import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import { describe, expect, it, vi } from "vitest";

import { fakeBackend, fakePorts, settingsFormOf } from "@/jetbrains/test/fakes.ts";

function newForm() {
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
  const { ports } = fakePorts({
    backend: fakeBackend({ answer: "" }),
    values: {}
  });
  const host = createCoreHost({
    ports: {
      ...ports,
      vault
    }
  });
  return {
    form: settingsFormOf({
      host,
      config: ports.config
    }),
    stored,
    refreshAgents: vi.spyOn(host, "refreshAgents")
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

  it.each([
    ["narration.autoPlay", true, { isNarrationAutoPlay: true }],
    ["narration.rate", 500, { narrationRate: 100 }],
    ["micMode", "nonsense", { micMode: "voiceTyping" }]
  ] as const)("saves %s and reads it back, clamped or by default when it does not fit", async (key, value, shown) => {
    const { form } = newForm();
    expect(
      await form.change({
        key,
        value
      })
    ).toMatchObject(shown);
  });

  it("keeps an API key in the vault and refreshes the agents, and forgets it again", async () => {
    const { form, stored, refreshAgents } = newForm();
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
    expect(refreshAgents).toHaveBeenCalledTimes(2);
  });

  it("ignores a blank key and an unknown provider", async () => {
    const { form, stored, refreshAgents } = newForm();
    await form.saveApiKey({
      providerId: KEY_PROVIDERS[0]?.id ?? "",
      key: "   "
    });
    await form.saveApiKey({
      providerId: "nope",
      key: "x"
    });
    expect(stored.size).toBe(0);
    expect(refreshAgents).not.toHaveBeenCalled();
  });
});
