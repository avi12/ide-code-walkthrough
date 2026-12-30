import { describe, expect, it } from "vitest";

import { createLive } from "@/jetbrains/src/host/live-walkthrough.ts";

/** A version of the plugin that notes when it starts and stops. */
function version({ name, log, isBroken = false }: { name: string; log: string[]; isBroken?: boolean }) {
  const swapListeners = new Set<() => void>();
  const running = {
    name,
    onSwap(listener: () => void) {
      swapListeners.add(listener);
      return () => swapListeners.delete(listener);
    }
  };
  let starting: Promise<typeof running> | undefined;
  return {
    name,
    ready() {
      if (starting === undefined) {
        log.push(`${name} starts`);
        starting = isBroken ? Promise.reject(new Error("broken")) : Promise.resolve(running);
      }

      return starting;
    },
    async swapOut() {
      await starting;
      log.push(`${name} stops`);
    },
    swapHost() {
      for (const listener of swapListeners) {
        listener();
      }
    }
  };
}

function followed(first: ReturnType<typeof version>) {
  const live = createLive(first);
  const shown: string[] = [];
  const stop = live.follow(running => shown.push(running.name));
  return {
    live,
    shown,
    stop
  };
}

describe("a page while an edit replaces the plugin", () => {
  it("goes on with the next version, which starts once the last one stopped", async () => {
    const log: string[] = [];
    const { live, shown } = followed(
      version({
        name: "first",
        log
      })
    );
    await expect.poll(() => shown).toEqual(["first"]);
    const second = version({
      name: "second",
      log
    });
    await live.replace(second);
    expect(shown).toEqual(["first", "second"]);
    expect(log).toEqual(["first starts", "first stops", "second starts"]);
    expect(live.current).toBe(second);
  });

  it("has what runs at once when it is made anew, so it never says that the plugin starts", async () => {
    const { live, shown } = followed(
      version({
        name: "first",
        log: []
      })
    );
    await expect.poll(() => shown).toEqual(["first"]);
    const again: string[] = [];
    live.follow(running => again.push(running.name));
    expect(again).toEqual(["first"]);
  });

  it("hears of a swap of the host alone, from the version that runs", async () => {
    const first = version({
      name: "first",
      log: []
    });
    const { live, shown } = followed(first);
    await expect.poll(() => shown).toEqual(["first"]);
    const second = version({
      name: "second",
      log: []
    });
    await live.replace(second);
    first.swapHost();
    expect(shown).toEqual(["first", "second"]);
    second.swapHost();
    expect(shown).toEqual(["first", "second", "second"]);
  });

  it("goes on with the version that repairs a broken one", async () => {
    const log: string[] = [];
    const { live, shown } = followed(
      version({
        name: "first",
        log
      })
    );
    await expect.poll(() => shown).toEqual(["first"]);
    await live.replace(
      version({
        name: "broken",
        log,
        isBroken: true
      })
    );
    await live.replace(
      version({
        name: "repaired",
        log
      })
    );
    expect(shown).toEqual(["first", "repaired"]);
  });

  it("hears nothing more once it is closed", async () => {
    const { live, shown, stop } = followed(
      version({
        name: "first",
        log: []
      })
    );
    await expect.poll(() => shown).toEqual(["first"]);
    stop();
    await live.replace(
      version({
        name: "second",
        log: []
      })
    );
    expect(shown).toEqual(["first"]);
  });
});
