import { describe, expect, it } from "vitest";

import { bytesToBase64 } from "./base64.ts";
import { audioEndMessage, audioMessage, setupMessage, textMessage, toolResponseMessage } from "./live-messages.ts";
import type { ClientMessage, SetupOptions } from "./live-messages.ts";
import { GeminiApiKey, liveModel, liveVoice, resumeHandle, toolCallId } from "./live-types.ts";
import { parseServerMessage } from "./server-messages.ts";
import { VOICE_TOOLS } from "./voice-tools.ts";

const required = <T>(value: T | undefined): T => {
  if (value === undefined) {
    throw new Error("expected a value");
  }

  return value;
};

const options: SetupOptions = {
  model: required(liveModel("gemini-test")),
  voice: required(liveVoice("Kore")),
  systemInstruction: "Be kind.",
  tools: [],
  resumeHandle: undefined
};

const parsed = (message: ClientMessage): unknown => JSON.parse(message);

const at = (value: unknown, ...path: readonly (string | number)[]): unknown =>
  path.reduce<unknown>(
    (current, key) => (typeof current === "object" && current !== null ? Reflect.get(current, key) : undefined),
    value
  );

describe("client messages", () => {
  it("setup asks for spoken audio in the chosen voice with transcripts both ways", () => {
    const setup = at(parsed(setupMessage(options)), "setup");
    expect(at(setup, "model")).toBe("models/gemini-test");
    expect(at(setup, "generationConfig", "responseModalities")).toEqual(["AUDIO"]);
    expect(at(setup, "generationConfig", "speechConfig", "voiceConfig", "prebuiltVoiceConfig", "voiceName")).toBe(
      "Kore"
    );
    expect(at(setup, "systemInstruction", "parts", 0, "text")).toBe("Be kind.");
    expect(at(setup, "inputAudioTranscription")).toEqual({});
    expect(at(setup, "outputAudioTranscription")).toEqual({});
    expect(at(setup, "contextWindowCompression")).toEqual({
      slidingWindow: {}
    });
  });

  it("setup resumes the earlier conversation when it has a handle", () => {
    expect(at(parsed(setupMessage(options)), "setup", "sessionResumption")).toEqual({});
    const resumed = setupMessage({
      ...options,
      resumeHandle: resumeHandle("abc")
    });
    expect(at(parsed(resumed), "setup", "sessionResumption")).toEqual({ handle: "abc" });
  });

  it("setup declares the voice tools as functions with typed parameters", () => {
    const declarations = at(
      parsed(
        setupMessage({
          ...options,
          tools: VOICE_TOOLS
        })
      ),
      "setup",
      "tools",
      0,
      "functionDeclarations"
    );
    const list = Array.isArray(declarations) ? declarations : [];
    const byName = new Map(list.map(declaration => [at(declaration, "name"), declaration]));
    expect(new Set(byName.keys())).toEqual(new Set(VOICE_TOOLS.map(tool => tool.name)));
    const walkThrough = at(byName.get("walk_through"), "parameters");
    expect(at(walkThrough, "type")).toBe("OBJECT");
    expect(at(walkThrough, "properties", "question", "type")).toBe("STRING");
    expect(at(walkThrough, "required")).toEqual(["question"]);
    const reply = at(byName.get("reply"), "parameters");
    expect(at(reply, "required")).toEqual(["text"]);
    expect(at(reply, "properties", "to_pade", "type")).toBe("BOOLEAN");
    expect(byName.get("next_step")).not.toHaveProperty("parameters");
  });

  it("a voice and a model cannot be blank", () => {
    expect(liveVoice("")).toBeUndefined();
    expect(liveModel(" ")).toBeUndefined();
    expect(() => new GeminiApiKey("")).toThrow(RangeError);
  });

  it("the API key never shows in text", () => {
    const key = new GeminiApiKey("secret-key");
    expect(String(key)).not.toContain("secret-key");
    expect(`${key}`).not.toContain("secret-key");
    expect(JSON.stringify({ key })).not.toContain("secret-key");
  });

  it("labels mic audio as 16 kHz PCM", () => {
    const audio = at(parsed(audioMessage(bytesToBase64(new Uint8Array([0, 0])))), "realtimeInput", "audio");
    expect(at(audio, "mimeType")).toBe("audio/pcm;rate=16000");
    expect(at(audio, "data")).toBe("AAA=");
  });

  it("ends the audio stream", () => {
    expect(parsed(audioEndMessage())).toEqual({
      realtimeInput: {
        audioStreamEnd: true
      }
    });
  });

  it("sends context as a turn that does not ask for an answer, and a briefing as one that does", () => {
    expect(parsed(textMessage("hello", false))).toEqual({
      clientContent: {
        turns: [
          {
            role: "user",
            parts: [{ text: "hello" }]
          }
        ],
        turnComplete: false
      }
    });
    expect(at(parsed(textMessage("hello", true)), "clientContent", "turnComplete")).toBe(true);
  });

  it("answers function calls with their id, name and result", () => {
    const response = toolResponseMessage([
      {
        id: toolCallId("call-1"),
        name: "next_step",
        result: "Now on step 2"
      }
    ]);
    expect(parsed(response)).toEqual({
      toolResponse: {
        functionResponses: [
          {
            id: "call-1",
            name: "next_step",
            response: {
              result: "Now on step 2"
            }
          }
        ]
      }
    });
  });
});

describe("server messages", () => {
  it("reports setup completion", () => {
    expect(parseServerMessage('{"setupComplete":{}}')).toEqual([{ kind: "setupComplete" }]);
  });

  it("decodes audio, transcripts, interruption and turn end in order", () => {
    const encoded = bytesToBase64(new Uint8Array([1, 2, 3, 4]));
    const events = parseServerMessage(
      JSON.stringify({
        serverContent: {
          interrupted: true,
          modelTurn: {
            parts: [
              {
                inlineData: {
                  mimeType: "audio/pcm;rate=24000",
                  data: encoded
                }
              }
            ]
          },
          inputTranscription: {
            text: "hi"
          },
          outputTranscription: {
            text: "hello"
          },
          turnComplete: true
        }
      })
    );
    expect(events).toEqual([
      { kind: "interrupted" },
      {
        kind: "audio",
        pcmBase64: encoded
      },
      {
        kind: "userText",
        text: "hi"
      },
      {
        kind: "modelText",
        text: "hello"
      },
      { kind: "turnComplete" }
    ]);
  });

  it("keeps only resumable handles and reports goAway", () => {
    expect(
      parseServerMessage('{"sessionResumptionUpdate":{"newHandle":"h1","resumable":true},"goAway":{"timeLeft":"10s"}}')
    ).toEqual([
      {
        kind: "resumable",
        handle: "h1"
      },
      { kind: "goAway" }
    ]);
    expect(parseServerMessage('{"sessionResumptionUpdate":{"newHandle":"h2","resumable":false}}')).toEqual([]);
  });

  it("reads function calls and their cancellation", () => {
    const events = parseServerMessage(
      '{"toolCall":{"functionCalls":[{"id":"c1","name":"go_to_step","args":{"step_number":3}},{"id":"c2","name":"next_step"}]}}'
    );
    expect(events).toEqual([
      {
        kind: "toolCall",
        calls: [
          {
            id: "c1",
            name: "go_to_step",
            args: {
              step_number: 3
            }
          },
          {
            id: "c2",
            name: "next_step",
            args: {}
          }
        ]
      }
    ]);
    expect(parseServerMessage('{"toolCallCancellation":{"ids":["c1"]}}')).toEqual([
      {
        kind: "toolCallCancellation",
        ids: ["c1"]
      }
    ]);
  });

  it("ignores text that is not a server message", () => {
    expect(parseServerMessage("not json")).toEqual([]);
    expect(parseServerMessage('{"serverContent":{"interrupted":"yes"}}')).toEqual([]);
    expect(parseServerMessage('{"serverContent":{"modelTurn":{"parts":{}}}}')).toEqual([]);
    expect(parseServerMessage("[1, 2]")).toEqual([]);
  });
});
