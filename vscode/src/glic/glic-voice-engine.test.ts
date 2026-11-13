import { NORMAL_RATE } from "@ide-code-walkthrough/shared";
import type { LineNumber, TurnId, VoiceName } from "@ide-code-walkthrough/shared";
import type { NarrationService } from "@ide-code-walkthrough/shared/node";
import { DEFAULT_LIVE_MODEL, DEFAULT_LIVE_VOICE } from "@ide-code-walkthrough/shared/voice";
import { afterEach, describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import { EMPTY_SNAPSHOT } from "@/vscode/src/session/snapshot.ts";
import type { SessionSnapshot } from "@/vscode/src/session/snapshot.ts";
import type { ObservableWalkthrough } from "@/vscode/src/voice/api-key-voice-engine.ts";

import { codeLinesOf } from "./code-lines.ts";
import { GlicSubscriptionEngine, nudgeSpeaker } from "./glic-voice-engine.ts";
import type { GlicEngineParts } from "./glic-voice-engine.ts";

function range({ start, end }: { start: number; end: number }) {
  return {
    start: brand<LineNumber>(start),
    end: brand<LineNumber>(end)
  };
}

describe("codeLinesOf", () => {
  const lines = ["one", "two", "three", "four"];

  it("numbers the step's lines from one", () => {
    expect(
      codeLinesOf({
        documentLines: lines,
        range: range({
          start: 2,
          end: 3
        })
      })
    ).toEqual([
      {
        number: 2,
        text: "two"
      },
      {
        number: 3,
        text: "three"
      }
    ]);
  });

  it("clamps to the document and gives nothing for an empty one", () => {
    expect(
      codeLinesOf({
        documentLines: lines,
        range: range({
          start: 3,
          end: 99
        })
      })
    ).toEqual([
      {
        number: 3,
        text: "three"
      },
      {
        number: 4,
        text: "four"
      }
    ]);
    expect(
      codeLinesOf({
        documentLines: [],
        range: range({
          start: 1,
          end: 2
        })
      })
    ).toBeUndefined();
  });
});

describe("nudgeSpeaker", () => {
  function narration(kind: "ready" | "failed") {
    return {
      narrate: () =>
        Promise.resolve(
          kind === "ready"
            ? {
                kind,
                outcome: {
                  kind: "spoken",
                  voice: brand<VoiceName>("v"),
                  clip: {
                    mimeType: "audio/mpeg",
                    audio: new Uint8Array([5]),
                    words: []
                  }
                }
              }
            : {
                kind,
                message: "no"
              }
        ),
      voices: () => Promise.resolve([])
    } satisfies NarrationService;
  }

  it("speaks the MP3 when narration is on, and nothing when it is off or fails", async () => {
    expect(
      await nudgeSpeaker({
        narration: narration("ready"),
        isEnabled: () => true
      })("hi", brand<VoiceName>("v"))
    ).toEqual(new Uint8Array([5]));
    expect(
      await nudgeSpeaker({
        narration: narration("ready"),
        isEnabled: () => false
      })("hi", brand<VoiceName>("v"))
    ).toBeUndefined();
    expect(
      await nudgeSpeaker({
        narration: narration("failed"),
        isEnabled: () => true
      })("hi", brand<VoiceName>("v"))
    ).toBeUndefined();
    expect(NORMAL_RATE).toBe(0);
  });
});

const engines: GlicSubscriptionEngine[] = [];

afterEach(() => {
  for (const engine of engines.splice(0)) {
    engine.dispose();
  }
});

describe("GlicSubscriptionEngine, with the extension on the other end", () => {
  it("pairs, and a cue Gemini speaks drives the walkthrough", async () => {
    const calls: string[] = [];
    const snapshot: SessionSnapshot = {
      ...EMPTY_SNAPSHOT,
      turns: [
        {
          id: brand<TurnId>(0),
          role: "user",
          text: "q",
          walkthrough: undefined
        }
      ]
    };
    const walkthrough: ObservableWalkthrough = {
      current: snapshot,
      canReplyToPade: false,
      ask: question => calls.push(`ask:${question}`),
      next: () => calls.push("next"),
      previous: () => calls.push("previous"),
      goTo: cursor => calls.push(`goTo:${cursor.stepIndex}`),
      reply: text => calls.push(`reply:${text}`),
      cancel: () => calls.push("cancel"),
      subscribe: () => () => undefined
    };
    const opened: string[] = [];
    const changes: number[] = [];
    const parts: GlicEngineParts = {
      walkthrough,
      settings: () => ({
        engine: "subscription",
        model: DEFAULT_LIVE_MODEL,
        voice: DEFAULT_LIVE_VOICE,
        language: "en"
      }),
      readLines: () => Promise.resolve(["x"]),
      speak: () => Promise.resolve(undefined),
      openExternal(url) {
        opened.push(url);
        return Promise.resolve(true);
      },
      onChange: () => changes.push(1),
      warn: () => undefined
    };
    const engine = new GlicSubscriptionEngine(parts);
    engines.push(engine);
    engine.start();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(opened).toHaveLength(1);
    const url = new URL(opened[0] ?? "");
    const pairResponse = await fetch(new URL("/code-walkthrough/api/pair", url.origin), {
      method: "POST",
      body: JSON.stringify({ code: url.searchParams.get("code") })
    });
    const pairing: {
      token: string;
      run: string;
      brief: string;
    } = JSON.parse(await pairResponse.text());
    expect(pairing.brief).toContain("VS Code");
    function report(body: object) {
      return fetch(new URL("/code-walkthrough/api/report", url.origin), {
        method: "POST",
        headers: {
          authorization: `Bearer ${pairing.token}`
        },
        body: JSON.stringify({
          run: pairing.run,
          ...body
        })
      });
    }
    await report({
      kind: "state",
      state: "live",
      detail: ""
    });
    expect(engine.current.state).toBe("LISTENING");
    await report({
      kind: "caption",
      line: "p-1",
      speaker: "gemini",
      text: "Showing the next step. Showing step two.",
      isFinal: true
    });
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(calls).toEqual(["next"]);
    expect(changes.length).toBeGreaterThan(1);
    engine.stop();
    expect(engine.current.state).toBe("IDLE");
  });
});
