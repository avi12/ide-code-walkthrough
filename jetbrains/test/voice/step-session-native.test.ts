import { draftKeyOf } from "@ide-code-walkthrough/shared/protocol";
import type { Milliseconds, StepKey, StepView } from "@ide-code-walkthrough/shared/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { audioModule, FakePlayer, playerLog, settingsModule, TONE_AUDIO } from "@/jetbrains/test/voice/audio-fakes.ts";
import { brand } from "@/shared/src/brand.ts";

vi.mock("intellij-svelte/audio", () => audioModule);
vi.mock("@/jetbrains/src/config/plugin-settings.ts", () => settingsModule);

const { nativeClipHost } = await import("@/jetbrains/src/audio/native-clip.ts");
const { StepSession } = await import("@ide-code-walkthrough/shared/page/step-session.svelte.ts");

const KEY = brand<StepKey>("step-1");
const STARTS = [0, 100, 200].map(start => brand<Milliseconds>(start));

const STEP: StepView = {
  key: KEY,
  draft: draftKeyOf({
    chatId: undefined,
    key: KEY,
    reliesOn: undefined
  }),
  title: "A step",
  explanation: "It explains.",
  mermaid: null,
  location: "a.ts:1",
  area: null,
  index: 0,
  count: 1,
  isNarrationEnabled: true,
  isAutoPlay: false,
  thread: [],
  progress: null,
  model: null,
  effort: null,
  canRequestChange: false
};

function narrationMessage() {
  return {
    type: "narration",
    data: {
      key: KEY,
      mimeType: "audio/mpeg",
      audio: TONE_AUDIO,
      spans: [
        {
          text: "One ",
          word: 0
        },
        {
          text: "two ",
          word: 1
        },
        {
          text: "three",
          word: 2
        }
      ],
      starts: STARTS
    }
  } as const;
}

beforeEach(() => {
  vi.useFakeTimers();
  FakePlayer.instances.length = 0;
  playerLog.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a step session on the IDE's speakers", () => {
  it("plays the narration and moves the highlighted word with the player's position", async () => {
    const sent: unknown[] = [];
    const session = new StepSession({
      send: message => sent.push(message),
      clipHost: nativeClipHost(vi.fn())
    });
    session.receive({
      type: "step",
      data: STEP
    });
    session.receive(narrationMessage());
    await vi.waitFor(() => expect(session.player.isPlaying).toBe(true));

    const [player] = FakePlayer.instances;
    expect(session.player.isLoaded).toBe(true);
    expect(session.spans).toHaveLength(3);

    if (player) {
      player.currentTime = 0.15;
    }

    await vi.advanceTimersByTimeAsync(100);
    expect(session.player.currentWord).toBe(1);

    if (player) {
      player.currentTime = 0.25;
    }

    await vi.advanceTimersByTimeAsync(100);
    expect(session.player.currentWord).toBe(2);

    session.player.pause();
    expect(session.player.isPlaying).toBe(false);
    session.player.stop();
    expect(session.player.isLoaded).toBe(false);
    expect(session.player.currentWord).toBe(-1);
    expect(player?.isClosed).toBe(true);
  });
});
