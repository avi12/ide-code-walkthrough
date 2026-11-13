import { describe, expect, it } from "vitest";

import { createSerialQueue } from "./serial-queue.ts";

describe("createSerialQueue", () => {
  it("finishes jobs in order even when an earlier one is slower or fails", async () => {
    const enqueue = createSerialQueue();
    const finished: number[] = [];
    function wait(milliseconds: number) {
      return new Promise(resolve => setTimeout(resolve, milliseconds));
    }
    const first = enqueue(async () => {
      await wait(20);
      finished.push(1);
    });
    const second = enqueue(async () => {
      finished.push(2);
      throw new Error("boom");
    });
    const third = enqueue(async () => {
      finished.push(3);
    });
    await first;
    await expect(second).rejects.toThrow("boom");
    await third;
    expect(finished).toEqual([1, 2, 3]);
  });
});
