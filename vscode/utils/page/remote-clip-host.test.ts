import { STEP_CLIP } from "@ide-code-walkthrough/shared/protocol";
import type { ClipStateView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { describe, expect, it } from "vitest";

import { createRemoteClipHost } from "@/vscode/utils/page/remote-clip-host.ts";

function setUp() {
  const sent: WebviewMessage[] = [];
  const time = { now: 1000 };
  const host = createRemoteClipHost({
    send: message => sent.push(message),
    now: () => time.now
  });
  const clip = host.createClip();
  const events: string[] = [];
  for (const type of ["play", "pause", "ended"] as const) {
    clip.addEventListener(type, () => events.push(type));
  }

  /** The host's report of the clip, playing 400 ms into it unless told otherwise. */
  function report(state: Partial<ClipStateView> = {}) {
    host.receive({
      clip: STEP_CLIP,
      isPlaying: true,
      isEnded: false,
      positionMs: 400,
      ...state
    });
  }

  return {
    sent,
    time,
    clip,
    events,
    report
  };
}

describe("RemoteClipHost", () => {
  it("asks the extension host to play, pause, seek and stop the step's clip", async () => {
    const { sent, clip } = setUp();
    await clip.play();
    clip.pause();
    clip.currentTime = 2.5;
    clip.dispose();
    expect(sent).toEqual([
      {
        type: "clipPlay",
        clip: "step"
      },
      {
        type: "clipPause",
        clip: "step"
      },
      {
        type: "clipSeek",
        clip: "step",
        seconds: 2.5
      },
      {
        type: "clipStop",
        clip: "step"
      }
    ]);
  });

  it("mirrors the host's report, adding the time since it while the clip plays", () => {
    const { time, clip, events, report } = setUp();
    report();
    time.now += 150;
    expect(clip.paused).toBe(false);
    expect(clip.currentTime).toBeCloseTo(0.55);
    expect(events).toEqual(["play"]);
  });

  it("holds the position when paused and says so once", () => {
    const { time, clip, events, report } = setUp();
    report();
    report({
      isPlaying: false,
      positionMs: 700
    });
    time.now += 5000;
    expect(clip.currentTime).toBeCloseTo(0.7);
    expect(events).toEqual(["play", "pause"]);
  });

  it("says it ended, not paused, when the host says so", () => {
    const { clip, events, report } = setUp();
    report();
    report({
      isPlaying: false,
      isEnded: true
    });
    expect(clip.ended).toBe(true);
    expect(events).toEqual(["play", "ended"]);
  });

  it("ignores the report of another clip", () => {
    const { clip, events, report } = setUp();
    report({ clip: "answer-1" });
    expect(clip.paused).toBe(true);
    expect(events).toEqual([]);
  });
});
