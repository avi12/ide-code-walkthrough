import { describe, expect, it } from "vitest";

import { createVoiceTyping } from "@/shared/src/host/core/voice-typing.ts";
import type { SpeechProcess } from "@/shared/src/node/speech/index.ts";
import type { InsertPromptView, VoiceTypingView } from "@/shared/src/protocol/index.ts";

function harness({ canStart = true }: { canStart?: boolean } = {}) {
  const written: unknown[] = [];
  const lineListeners: ((line: string) => void)[] = [];
  const views: VoiceTypingView[] = [];
  const inserted: InsertPromptView[] = [];
  const warnings: string[] = [];
  const infos: string[] = [];
  const spawned: {
    binary: string;
    modelFolder: string;
  }[] = [];
  const process = {
    writeLine(line) {
      written.push(JSON.parse(line));
    },
    close() {},
    onLine(listener) {
      lineListeners.push(listener);
    },
    onExit() {}
  } satisfies SpeechProcess;
  const voiceTyping = createVoiceTyping({
    ports: {
      chat: {
        showVoiceTyping: view => views.push(view),
        insertPrompt: view => inserted.push(view)
      },
      notifier: {
        info: message => infos.push(message),
        warn: message => warnings.push(message)
      }
    },
    setup: {
      nativeFolder: "/plugin/native",
      modelFolder: "/data/speech",
      spawn(call) {
        spawned.push(call);

        if (!canStart) {
          throw new Error("missing binary");
        }

        return process;
      }
    }
  });
  return {
    voiceTyping,
    written,
    views,
    inserted,
    warnings,
    infos,
    spawned,
    say(event: object) {
      for (const listener of lineListeners) {
        listener(JSON.stringify(event));
      }
    }
  };
}

describe("VoiceTyping", () => {
  it("listens on the first press, stops on the second and types the transcript into the prompt", () => {
    const test = harness();
    test.voiceTyping.press();
    expect(test.spawned[0]?.modelFolder).toBe("/data/speech");
    expect(test.voiceTyping.view().state).toBe("starting");
    test.say({ type: "listening" });
    test.say({
      type: "level",
      value: 0.5
    });
    expect(test.voiceTyping.view()).toEqual({
      state: "listening",
      level: 0.5,
      downloadPercent: null
    });
    test.voiceTyping.press();
    test.say({ type: "transcribing" });
    expect(test.voiceTyping.view().state).toBe("transcribing");
    test.voiceTyping.press();
    test.say({
      type: "transcript",
      text: "how does the parser work",
      language: "en"
    });
    expect(test.written).toEqual([{ type: "start" }, { type: "stop" }]);
    expect(test.inserted).toEqual([{ text: "how does the parser work" }]);
    expect(test.voiceTyping.view().state).toBe("idle");
  });

  it("shows the first download's progress and clears it when done", () => {
    const test = harness();
    test.voiceTyping.press();
    test.say({
      type: "modelProgress",
      receivedBytes: 40,
      totalBytes: 100
    });
    expect(test.voiceTyping.view().downloadPercent).toBe(40);
    test.say({
      type: "modelProgress",
      receivedBytes: 100,
      totalBytes: 100
    });
    expect(test.voiceTyping.view().downloadPercent).toBeNull();
  });

  it("says when nothing was heard, and types nothing", () => {
    const test = harness();
    test.voiceTyping.press();
    test.say({
      type: "transcript",
      text: "",
      language: null
    });
    expect(test.inserted).toEqual([]);
    expect(test.infos).toHaveLength(1);
  });

  it("puts an engine failure in words and returns to rest", () => {
    const test = harness();
    test.voiceTyping.press();
    test.say({ type: "listening" });
    test.say({
      type: "error",
      kind: "microphoneBlocked",
      message: "denied"
    });
    expect(test.warnings).toHaveLength(1);
    expect(test.voiceTyping.view().state).toBe("idle");
  });

  it("warns when the engine cannot start", () => {
    const test = harness({ canStart: false });
    test.voiceTyping.press();
    expect(test.warnings).toHaveLength(1);
    expect(test.warnings[0]).toContain("missing binary");
    expect(test.voiceTyping.view().state).toBe("idle");
  });

  it("cancels what runs and ignores a cancel at rest", () => {
    const test = harness();
    test.voiceTyping.cancel();
    test.voiceTyping.press();
    test.voiceTyping.cancel();
    expect(test.written).toEqual([{ type: "start" }, { type: "cancel" }]);
    expect(test.voiceTyping.view().state).toBe("idle");
  });
});
