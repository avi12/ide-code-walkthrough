import { beforeEach, describe, expect, it, vi } from "vitest";

import { PreviewKind } from "@/jetbrains/src/settings/settings-form.ts";
import type { Preview } from "@/jetbrains/src/settings/settings-form.ts";
import { audioModule, FakePlayer, playerLog, settingsModule, TONE_AUDIO } from "@/jetbrains/test/voice/audio-fakes.ts";

vi.mock("intellij-svelte/audio", () => audioModule);
vi.mock("@/jetbrains/src/config/plugin-settings.ts", () => settingsModule);

const { VoiceSample } = await import("@/jetbrains/src/audio/voice-sample.svelte.ts");

const TEXT = "One two";
const SECOND_WORD = 4;
const READY = {
  kind: PreviewKind.READY,
  audio: TONE_AUDIO,
  words: [
    {
      character: 0,
      seconds: 0
    },
    {
      character: SECOND_WORD,
      seconds: 1
    }
  ]
} satisfies Preview;

beforeEach(() => {
  FakePlayer.instances.length = 0;
  playerLog.length = 0;
});

/** A sample of `TEXT`, and each text a clip was asked for. */
function setUp(preview: Preview = READY) {
  const asked: string[] = [];
  const sample = new VoiceSample(text => {
    asked.push(text);
    return Promise.resolve(preview);
  });
  sample.text = TEXT;
  return {
    sample,
    asked
  };
}

async function heard(sample: InstanceType<typeof VoiceSample>) {
  await vi.waitFor(() => expect(sample.isPlaying).toBe(true));
}

/** Long enough for a clip that was asked for to be playing. */
async function settled() {
  await new Promise(resolve => {
    setTimeout(resolve, 50);
  });
}

describe("the text a voice is tried with", () => {
  it("is not read while it is typed, only once its button is pressed", async () => {
    const { sample, asked } = setUp();
    await settled();
    expect(asked).toEqual([]);
    sample.press();
    await heard(sample);
    sample.text = "Three";
    expect(sample.isPlaying).toBe(false);
    await settled();
    expect(asked).toEqual([TEXT]);
    sample.text = TEXT;
    sample.press();
    await heard(sample);
    expect(asked).toEqual([TEXT, TEXT]);
  });

  it("is read by itself after a change of voice or speed, going on from the word being said", async () => {
    const { sample, asked } = setUp();
    sample.replay();
    await heard(sample);
    Object.assign(FakePlayer.instances[0] ?? {}, { currentTime: 1.5 });
    sample.replay();
    await vi.waitFor(() => expect(FakePlayer.instances).toHaveLength(2));
    await heard(sample);
    FakePlayer.instances[1]?.finish();
    sample.replay();
    await heard(sample);
    expect(asked).toEqual([TEXT, "two", TEXT]);
  });

  it("is read by itself on another device, unless it is being heard and moves there", async () => {
    const { sample, asked } = setUp();
    sample.playOnDevice();
    await heard(sample);
    sample.playOnDevice();
    expect(FakePlayer.instances).toHaveLength(1);
    sample.press();
    sample.playOnDevice();
    await heard(sample);
    expect(FakePlayer.instances).toHaveLength(2);
    expect(asked).toEqual([TEXT]);
  });

  it("falls silent with another company, also when its clip is still being made", async () => {
    const { sample } = setUp();
    sample.press();
    sample.drop();
    await settled();
    expect(FakePlayer.instances).toHaveLength(0);
    sample.press();
    await heard(sample);
    sample.drop();
    await settled();
    expect(sample.isPlaying).toBe(false);
    expect(sample.isReady).toBe(false);
  });

  it("says why there is no clip, until the next try", async () => {
    const { sample } = setUp({
      kind: PreviewKind.FAILED,
      message: "No sound"
    });
    sample.press();
    await vi.waitFor(() => expect(sample.failure).toBe("No sound"));
    sample.press();
    expect(sample.failure).toBeUndefined();
  });
});
