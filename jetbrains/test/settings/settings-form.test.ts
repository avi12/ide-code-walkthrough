import { KEY_PROVIDERS } from "@ide-code-walkthrough/shared";
import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import { createAgentRegistry } from "@ide-code-walkthrough/shared/node";
import type { AgentRegistry, CliTool } from "@ide-code-walkthrough/shared/node";
import { idleProgramWatch } from "@ide-code-walkthrough/shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LOOK_INTERVAL_MS } from "@/jetbrains/src/settings/settings-form.ts";
import { fakeBackend, fakePorts, settingsFormOf } from "@/jetbrains/test/fakes.ts";

function newForm(registry?: AgentRegistry) {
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
      vault,
      options: {
        ...ports.options,
        registry: registry ?? ports.options.registry
      }
    }
  });
  return {
    host,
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

describe("watchAgents", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A page over a machine whose installed tools are the test's. */
  function openPage() {
    const tools = new Map<CliTool, string>();
    const { form, host } = newForm(
      createAgentRegistry({
        detect: () => new Map(tools),
        watcher: idleProgramWatch
      })
    );
    const onChange = vi.fn();
    return {
      tools,
      host,
      onChange,
      stop: form.watchAgents(onChange)
    };
  }

  it("tells the open page and the chat of a tool that is installed or removed, and a closed page nothing", async () => {
    const { tools, host, onChange, stop } = openPage();

    tools.set("claude", "/bin/claude");
    await host.lookForAgents();
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(host.session.current.offeredAgents).toContain("claude");

    tools.set("copilot", "/bin/copilot");
    tools.delete("claude");
    await host.lookForAgents();
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    expect(host.session.current.offeredAgents).toContain("copilot");
    expect(host.session.current.offeredAgents).not.toContain("claude");

    stop();
    tools.clear();
    await host.lookForAgents();
    await vi.waitFor(() => expect(host.session.current.offeredAgents).not.toContain("copilot"));
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("looks by itself while the page is open, and no more once it closed", async () => {
    vi.useFakeTimers();
    const { tools, onChange, stop } = openPage();

    tools.set("claude", "/bin/claude");
    await vi.advanceTimersByTimeAsync(LOOK_INTERVAL_MS);
    expect(onChange).toHaveBeenCalledTimes(1);

    stop();
    tools.clear();
    await vi.advanceTimersByTimeAsync(LOOK_INTERVAL_MS);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
