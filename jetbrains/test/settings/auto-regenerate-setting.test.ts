import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import { CONFIG_KEYS } from "@ide-code-walkthrough/shared/settings";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeBackend, fakePorts, WALKTHROUGH_ANSWER } from "@/jetbrains/test/fakes.ts";
import type * as AutoRegenerationModule from "@/shared/src/reliance/auto-regeneration.ts";

const switched = vi.hoisted(() => vi.fn<() => void>());

vi.mock("@/shared/src/reliance/auto-regeneration.ts", async importOriginal => {
  const original = await importOriginal<typeof AutoRegenerationModule>();
  return {
    ...original,
    createAutoRegeneration(ports: AutoRegenerationModule.AutoRegenerationPorts) {
      const regeneration = original.createAutoRegeneration(ports);
      return {
        ...regeneration,
        switched() {
          switched();
          regeneration.switched();
        }
      };
    }
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  switched.mockClear();
});

describe("auto-regeneration switched on the settings page", () => {
  it("acts as the panel's switch does, once per move", () => {
    const values: Record<string, unknown> = { agent: "ollama" };
    const { ports } = fakePorts({
      backend: fakeBackend({ answer: WALKTHROUGH_ANSWER }),
      values
    });
    const host = createCoreHost({ ports });
    host.settingsChanged();
    expect(switched).not.toHaveBeenCalled();

    values[CONFIG_KEYS.AUTO_REGENERATE] = true;
    host.settingsChanged();
    host.settingsChanged();
    expect(switched).toHaveBeenCalledOnce();
    host.dispose();
  });
});
