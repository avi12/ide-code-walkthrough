import { describe, expect, it } from "vitest";

import { CaptionSpeaker } from "./bridge-vocab.ts";
import { CaptionTracker, parseCaption } from "./captions.ts";

const QUIET_MS = 1500;

function tracker() {
  return new CaptionTracker<object>({
    page: "p",
    quietMs: QUIET_MS
  });
}

describe("parseCaption", () => {
  it("reads the speaker from the label and tidies the words", () => {
    expect(parseCaption("You:  how does   login work")).toEqual({
      speaker: CaptionSpeaker.USER,
      text: "how does login work"
    });
    expect(parseCaption(" Gemini : Starting a walkthrough:")).toEqual({
      speaker: CaptionSpeaker.GEMINI,
      text: "Starting a walkthrough:"
    });
  });

  it("ignores text without a label", () => {
    expect(parseCaption("Something went wrong")).toBeNull();
    expect(parseCaption("Gemini said: hi")).toBeNull();
  });
});

describe("CaptionTracker", () => {
  it("reports a growing line each time it changes, then once as final when it goes quiet", () => {
    const captions = tracker();
    const line = {};
    expect(
      captions.update({
        seen: [
          {
            key: line,
            raw: "Gemini: Showing"
          }
        ],
        now: 0
      })
    ).toEqual([
      {
        line: "p-0",
        speaker: "gemini",
        text: "Showing",
        isFinal: false
      }
    ]);
    expect(
      captions.update({
        seen: [
          {
            key: line,
            raw: "Gemini: Showing"
          }
        ],
        now: 500
      })
    ).toEqual([]);
    expect(
      captions.update({
        seen: [
          {
            key: line,
            raw: "Gemini: Showing the next step."
          }
        ],
        now: 800
      })
    ).toEqual([
      {
        line: "p-0",
        speaker: "gemini",
        text: "Showing the next step.",
        isFinal: false
      }
    ]);
    expect(
      captions.update({
        seen: [
          {
            key: line,
            raw: "Gemini: Showing the next step."
          }
        ],
        now: 800 + QUIET_MS
      })
    ).toEqual([
      {
        line: "p-0",
        speaker: "gemini",
        text: "Showing the next step.",
        isFinal: true
      }
    ]);
    expect(
      captions.update({
        seen: [
          {
            key: line,
            raw: "Gemini: Showing the next step. Late"
          }
        ],
        now: 9000
      })
    ).toEqual([]);
  });

  it("makes a line final as soon as a newer line follows it, and numbers lines in order", () => {
    const captions = tracker();
    const user = {};
    const gemini = {};
    captions.update({
      seen: [
        {
          key: user,
          raw: "You: next"
        }
      ],
      now: 0
    });
    expect(
      captions.update({
        seen: [
          {
            key: user,
            raw: "You: next please"
          },
          {
            key: gemini,
            raw: "Gemini: Sure"
          }
        ],
        now: 100
      })
    ).toEqual([
      {
        line: "p-0",
        speaker: "user",
        text: "next please",
        isFinal: true
      },
      {
        line: "p-1",
        speaker: "gemini",
        text: "Sure",
        isFinal: false
      }
    ]);
  });

  it("skips a label that has no words yet", () => {
    const captions = tracker();
    expect(
      captions.update({
        seen: [
          {
            key: {},
            raw: "Gemini:"
          }
        ],
        now: 0
      })
    ).toEqual([]);
  });
});
