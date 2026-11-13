import type { ChatHostMessage } from "@ide-code-walkthrough/shared/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WebviewVoiceAudio } from "./webview-voice-audio.ts";

const WORKLET = "https://x/mic-worklet.js";

function setUp(workletUri: string | undefined = WORKLET) {
  const posted: ChatHostMessage[] = [];
  const audio = new WebviewVoiceAudio(
    message => posted.push(message),
    () => workletUri
  );
  const heard: {
    mic: string[];
    speaking: boolean[];
  } = {
    mic: [],
    speaking: []
  };
  const handlers = {
    onMicrophone: (pcm: string) => heard.mic.push(pcm),
    onSpeaking: (isSpeaking: boolean) => heard.speaking.push(isSpeaking)
  };
  return {
    audio,
    posted,
    heard,
    handlers
  };
}

describe("WebviewVoiceAudio", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("asks the page to open the devices and resolves when it says they are ready", async () => {
    const { audio, posted, handlers } = setUp();
    const opening = audio.open(handlers);
    expect(posted).toEqual([
      {
        type: "voiceOpen",
        workletUri: "https://x/mic-worklet.js"
      }
    ]);
    expect(audio.handle({ type: "voiceDevicesReady" })).toBe(true);
    expect(await opening).toEqual({ kind: "opened" });
  });

  it("resolves unavailable with the page's reason", async () => {
    const { audio, handlers } = setUp();
    const opening = audio.open(handlers);
    audio.handle({
      type: "voiceDevicesFailed",
      reason: "blocked"
    });
    expect(await opening).toEqual({
      kind: "unavailable",
      reason: "blocked"
    });
  });

  it("gives up when the page never answers", async () => {
    const { audio, handlers } = setUp();
    const opening = audio.open(handlers);
    vi.advanceTimersByTime(10_001);
    expect(await opening).toMatchObject({ kind: "unavailable" });
  });

  it("is unavailable when the chat has no page", async () => {
    const posted: ChatHostMessage[] = [];
    const audio = new WebviewVoiceAudio(
      message => posted.push(message),
      () => undefined
    );
    const { handlers } = setUp();
    expect(await audio.open(handlers)).toMatchObject({ kind: "unavailable" });
    expect(posted).toEqual([]);
  });

  it("passes the mic and the speaking state to the engine, until closed", async () => {
    const { audio, heard, handlers, posted } = setUp();
    const opening = audio.open(handlers);
    audio.handle({ type: "voiceDevicesReady" });
    await opening;
    audio.handle({
      type: "voiceMic",
      pcm: "AAA="
    });
    audio.handle({
      type: "voiceSpeaking",
      isSpeaking: true
    });
    audio.close();
    audio.handle({
      type: "voiceMic",
      pcm: "late"
    });
    expect(heard).toEqual({
      mic: ["AAA="],
      speaking: [true]
    });
    expect(posted.at(-1)).toEqual({ type: "voiceClose" });
  });

  it("sends audio and flushes to the page, and ignores messages that are not about the devices", () => {
    const { audio, posted } = setUp();
    audio.play("BBB=");
    audio.flush();
    expect(posted).toEqual([
      {
        type: "voiceAudio",
        pcm: "BBB="
      },
      { type: "voiceFlush" }
    ]);
    expect(audio.handle({ type: "next" })).toBe(false);
  });
});
