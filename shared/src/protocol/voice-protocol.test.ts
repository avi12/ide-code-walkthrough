import { describe, expect, it } from "vitest";

import { parseChatHostMessage, parseWebviewMessage } from "./parse.ts";

describe("voice messages", () => {
  it("reads what the page reports about its devices and audio", () => {
    expect(parseWebviewMessage({ type: "voiceDevicesReady" })).toEqual({ type: "voiceDevicesReady" });
    expect(
      parseWebviewMessage({
        type: "voiceDevicesFailed",
        reason: "denied"
      })
    ).toEqual({
      type: "voiceDevicesFailed",
      reason: "denied"
    });
    expect(
      parseWebviewMessage({
        type: "voiceMic",
        pcm: "AAA="
      })
    ).toEqual({
      type: "voiceMic",
      pcm: "AAA="
    });
    expect(
      parseWebviewMessage({
        type: "voiceSpeaking",
        isSpeaking: true
      })
    ).toEqual({
      type: "voiceSpeaking",
      isSpeaking: true
    });
  });

  it("drops malformed page messages", () => {
    expect(parseWebviewMessage({ type: "voiceMic" })).toBeUndefined();
    expect(
      parseWebviewMessage({
        type: "voiceSpeaking",
        isSpeaking: "yes"
      })
    ).toBeUndefined();
    expect(parseWebviewMessage({ type: "voiceDevicesFailed" })).toBeUndefined();
  });

  it("reads what the host tells the page to do with the devices", () => {
    expect(
      parseChatHostMessage({
        type: "voiceOpen",
        workletUri: "https://x/mic.js"
      })
    ).toEqual({
      type: "voiceOpen",
      workletUri: "https://x/mic.js"
    });
    expect(
      parseChatHostMessage({
        type: "voiceAudio",
        pcm: "AAA="
      })
    ).toEqual({
      type: "voiceAudio",
      pcm: "AAA="
    });
    expect(parseChatHostMessage({ type: "voiceFlush" })).toEqual({ type: "voiceFlush" });
    expect(parseChatHostMessage({ type: "voiceClose" })).toEqual({ type: "voiceClose" });
    expect(parseChatHostMessage({ type: "voiceOpen" })).toBeUndefined();
  });
});
