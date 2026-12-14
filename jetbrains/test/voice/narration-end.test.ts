import { NarrationPlayer } from "@ide-code-walkthrough/shared/page/narration.svelte.ts";
import { describe, expect, it } from "vitest";

import { milliseconds, stepKey } from "@/shared/src/protocol/schema/ids.ts";

describe("the narration's end", () => {
  it("lights no word again for a frame that arrives after it", async () => {
    const listeners = new Map<string, () => void>();
    const frames: (() => void)[] = [];
    const audio = {
      currentTime: 0,
      paused: false,
      ended: false,
      play: async () => listeners.get("play")?.(),
      pause: () => undefined,
      dispose: () => undefined,
      addEventListener(type: string, listener: () => void) {
        listeners.set(type, listener);
      }
    };
    const player = new NarrationPlayer(() => undefined, {
      createClip: () => audio,
      requestFrame: callback => frames.push(callback),
      cancelFrame: () => undefined
    });
    const clip = {
      audio: "",
      spans: [
        {
          text: "done",
          word: 0
        }
      ],
      starts: [milliseconds(0)]
    };
    player.load({
      ...clip,
      key: stepKey("step"),
      mimeType: "audio/mpeg"
    });
    await player.play();
    audio.ended = true;
    listeners.get("ended")?.();
    frames.at(-1)?.();
    expect(player.currentWord).toBe(-1);
  });
});
