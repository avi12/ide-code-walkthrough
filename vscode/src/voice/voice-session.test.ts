import { IDLE_VOICE } from "@ide-code-walkthrough/shared/voice";
import type { VoiceStatus } from "@ide-code-walkthrough/shared/voice";
import { describe, expect, it } from "vitest";

import type { VoiceEngine } from "./voice-engine.ts";
import { VoiceSession } from "./voice-session.ts";
import { voiceViewOf } from "./voice-view.ts";

class FakeEngine implements VoiceEngine {
  current: VoiceStatus = IDLE_VOICE;
  started = 0;
  stopped = 0;
  disposed = 0;
  start() {
    this.started += 1;
    this.current = {
      state: "LISTENING",
      captions: [],
      error: null
    };
  }
  stop() {
    this.stopped += 1;
    this.current = IDLE_VOICE;
  }
  dispose() {
    this.disposed += 1;
  }
}

describe("VoiceSession", () => {
  it("toggles the chosen engine on and off", () => {
    const engine = new FakeEngine();
    const session = new VoiceSession(
      { apiKey: engine },
      () => "apiKey",
      () => undefined
    );
    session.toggle();
    expect(session.current.state).toBe("LISTENING");
    session.toggle();
    expect(session.current.state).toBe("IDLE");
    expect([engine.started, engine.stopped]).toEqual([1, 1]);
  });

  it("stops the engine that ran last when the settings pick another", () => {
    const first = new FakeEngine();
    const second = new FakeEngine();
    let kind: "apiKey" | "subscription" = "apiKey";
    const session = new VoiceSession(
      {
        apiKey: first,
        subscription: second
      },
      () => kind,
      () => undefined
    );
    session.start();
    kind = "subscription";
    session.start();
    expect(first.stopped).toBe(1);
    expect(second.started).toBe(1);
  });

  it("says so when the chosen engine does not exist here, and tells the page", () => {
    let changes = 0;
    const session = new VoiceSession(
      {},
      () => "subscription",
      () => {
        changes += 1;
      }
    );
    session.start();
    expect(session.current.state).toBe("ERROR");
    expect(session.current.error).toContain("subscription");
    expect(changes).toBe(1);
    session.stop();
    expect(session.current).toEqual(IDLE_VOICE);
  });

  it("disposes every engine", () => {
    const engine = new FakeEngine();
    new VoiceSession(
      { apiKey: engine },
      () => "apiKey",
      () => undefined
    ).dispose();
    expect(engine.disposed).toBe(1);
  });
});

describe("voiceViewOf", () => {
  it("is live only when the mic mode is Gemini Live", () => {
    expect(
      voiceViewOf({
        status: IDLE_VOICE,
        isLive: true
      })
    ).toEqual({
      isLive: true,
      state: "IDLE",
      captions: [],
      error: null
    });
    expect(
      voiceViewOf({
        status: IDLE_VOICE,
        isLive: false
      }).isLive
    ).toBe(false);
  });
});
