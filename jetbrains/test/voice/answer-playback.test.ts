import type { TurnId } from "@ide-code-walkthrough/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { audioModule, FakePlayer, settingsModule, TONE_AUDIO } from "@/jetbrains/test/voice/audio-fakes.ts";
import { brand } from "@/shared/src/brand.ts";

vi.mock("intellij-svelte/audio", () => audioModule);
vi.mock("@/jetbrains/src/config/plugin-settings.ts", () => settingsModule);

const { AnswerPlayback } = await import("@/jetbrains/src/audio/answer-playback.svelte.ts");

const TURN = brand<TurnId>(3);

function playback() {
  const sent: unknown[] = [];
  return {
    sent,
    answers: new AnswerPlayback({
      send: message => sent.push(message),
      onFailure: vi.fn()
    })
  };
}

beforeEach(() => {
  FakePlayer.instances.length = 0;
});

describe("AnswerPlayback", () => {
  it("asks the host for the answer's audio on the first press and shows it preparing", () => {
    const { sent, answers } = playback();
    answers.listen(TURN);
    expect(sent).toEqual([
      {
        type: "narrateAnswer",
        turn: TURN
      }
    ]);
    expect(answers.states).toMatchObject([
      {
        turn: TURN,
        isPreparing: true,
        isPlaying: false
      }
    ]);
  });

  it("plays the audio once it arrives, and a press then pauses and resumes it", async () => {
    const { answers } = playback();
    answers.listen(TURN);
    answers.showNarration({
      turn: TURN,
      mimeType: "audio/mpeg",
      audio: TONE_AUDIO
    });
    await vi.waitFor(() => expect(answers.states[0]?.isPlaying).toBe(true));
    expect(answers.states[0]?.isPreparing).toBe(false);

    answers.listen(TURN);
    expect(answers.states[0]?.isPlaying).toBe(false);
    answers.listen(TURN);
    await vi.waitFor(() => expect(answers.states[0]?.isPlaying).toBe(true));

    FakePlayer.instances[0]?.finish();
    expect(answers.states[0]?.isPlaying).toBe(false);
  });

  it("shows why an answer has no audio", () => {
    const { answers } = playback();
    answers.listen(TURN);
    answers.showFailure({
      turn: TURN,
      message: "No voice."
    });
    expect(answers.states[0]?.status).toBe("No voice.");
  });
});
