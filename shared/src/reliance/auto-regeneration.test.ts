import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAutoRegeneration, SETTLE_MS } from "./auto-regeneration.ts";

describe("automatic regeneration", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    const state = {
      isOn: true,
      isBusy: false,
      hasGoneFile: false,
      runs: 0
    };
    const regeneration = createAutoRegeneration({
      isOn: () => state.isOn,
      isBusy: () => state.isBusy,
      hasGoneFile: () => state.hasGoneFile,
      regenerate() {
        state.runs += 1;
      }
    });
    return {
      state,
      regeneration
    };
  }

  it("runs once the code has settled", () => {
    const { state, regeneration } = setup();
    regeneration.schedule();
    vi.advanceTimersByTime(SETTLE_MS - 1);
    regeneration.schedule();
    vi.advanceTimersByTime(SETTLE_MS - 1);
    expect(state.runs).toBe(0);
    vi.advanceTimersByTime(1);
    expect(state.runs).toBe(1);
  });

  it("waits while the agent is busy", () => {
    const { state, regeneration } = setup();
    state.isBusy = true;
    regeneration.schedule();
    vi.advanceTimersByTime(SETTLE_MS);
    expect(state.runs).toBe(0);
    state.isBusy = false;
    vi.advanceTimersByTime(SETTLE_MS);
    expect(state.runs).toBe(1);
  });

  it("runs at once when switched on, and waits only for a busy agent", () => {
    const { state, regeneration } = setup();
    regeneration.switched();
    expect(state.runs).toBe(1);
    state.isBusy = true;
    regeneration.switched();
    state.isBusy = false;
    vi.advanceTimersByTime(SETTLE_MS);
    expect(state.runs).toBe(2);
  });

  it("does nothing while switched off", () => {
    const { state, regeneration } = setup();
    state.isOn = false;
    regeneration.schedule();
    vi.advanceTimersByTime(SETTLE_MS * 2);
    expect(state.runs).toBe(0);
  });

  it("is called off when the removed file comes back before the code has settled", () => {
    const { state, regeneration } = setup();
    state.isOn = false;
    state.hasGoneFile = true;
    regeneration.schedule();
    vi.advanceTimersByTime(SETTLE_MS - 1);
    state.hasGoneFile = false;
    regeneration.schedule();
    vi.advanceTimersByTime(SETTLE_MS);
    expect(state.runs).toBe(0);
  });

  it("runs while switched off when a step's file was removed", () => {
    const { state, regeneration } = setup();
    state.isOn = false;
    state.hasGoneFile = true;
    regeneration.schedule();
    vi.advanceTimersByTime(SETTLE_MS);
    expect(state.runs).toBe(1);
  });
});
