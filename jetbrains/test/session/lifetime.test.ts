import { describe, expect, it } from "vitest";

import { createLifetime } from "@/jetbrains/src/host/lifetime.ts";

/** Hosts that come up only when the test lets them, each lighting the editor's lines as it does. */
function slowHosts() {
  const lit = new Set<number>();
  const doors: (() => void)[] = [];
  const lifetime = createLifetime(async signal => {
    const id = doors.length;
    await new Promise<void>(resolve => {
      doors.push(resolve);
    });

    if (signal.aborted) {
      return undefined;
    }

    lit.add(id);
    return { id };
  });
  return {
    lifetime,
    lit,
    finishStarting(id: number) {
      doors[id]?.();
    }
  };
}

describe("one running host", () => {
  it("is started once for everybody who asks", async () => {
    const { lifetime, lit, finishStarting } = slowHosts();
    const asked = [lifetime.ready(), lifetime.ready()];
    finishStarting(0);
    expect(await Promise.all(asked)).toEqual([{ id: 0 }, { id: 0 }]);
    expect([...lit]).toEqual([0]);
  });

  it("never comes up when the plugin stops while it is starting, so nothing it lit is left behind", async () => {
    const { lifetime, lit, finishStarting } = slowHosts();
    const early = lifetime.ready();
    lifetime.abandon();
    const next = lifetime.ready();
    finishStarting(0);
    finishStarting(1);
    expect(await next).toEqual({ id: 1 });
    expect(await early).toEqual({ id: 1 });
    expect([...lit]).toEqual([1]);
  });

  it("is handed over once it is up, and the next ask starts another", async () => {
    const { lifetime, finishStarting } = slowHosts();
    void lifetime.ready();
    const taken = lifetime.take();
    finishStarting(0);
    expect(await taken).toEqual({ id: 0 });
    const next = lifetime.ready();
    finishStarting(1);
    expect(await next).toEqual({ id: 1 });
  });
});
