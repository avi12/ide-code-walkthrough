import { describe, expect, it } from "vitest";

import { bytesToBase64 } from "./base64.ts";
import { audioEndMessage, audioMessage, setupMessage, textMessage, toolResponseMessage } from "./live-messages.ts";
import type { ClientMessage, SetupOptions } from "./live-messages.ts";
import { GeminiApiKey, liveModel, liveVoice, resumeHandle, toolCallId } from "./live-types.ts";
import { parseServerMessage } from "./server-messages.ts";
import { VOICE_TOOLS } from "./voice-tools.ts";

function required<T>(value: T | undefined) {
  if (value === undefined) {
    throw new Error("expected a value");
  }

  return value;
}

const options: SetupOptions = {
  model: required(liveModel("gemini-test")),
  voice: required(liveVoice("Kore")),
  systemInstruction: "Be kind.",
  tools: [],
  resumeHandle: undefined
};

function parsed(message: ClientMessage) {
  return JSON.parse(message);
}

function valueAt({ value, path }: { value: unknown; path: readonly (string | number)[] }) {
  let current = value;
  for (const key of path) {
    const isObject = typeof current === "object" && current !== null;
    current = isObject ? (current as Record<string | number, unknown>)[key] : undefined;
  }
  return current;
}

describe("client messages", () => {
  it("setup asks for spoken audio in the chosen voice with transcripts both ways", () => {
    const setup = valueAt({
      value: parsed(setupMessage(options)),
      path: ["setup"]
    });
    expect(
      valueAt({
        value: setup,
        path: ["model"]
      })
    ).toBe("models/gemini-test");
    expect(
      valueAt({
        value: setup,
        path: ["generationConfig", "responseModalities"]
      })
    ).toEqual(["AUDIO"]);
    expect(
      valueAt({
        value: setup,
        path: ["generationConfig", "speechConfig", "voiceConfig", "prebuiltVoiceConfig", "voiceName"]
      })
    ).toBe("Kore");
    expect(
      valueAt({
        value: setup,
        path: ["systemInstruction", "parts", 0, "text"]
      })
    ).toBe("Be kind.");
    expect(
      valueAt({
        value: setup,
        path: ["inputAudioTranscription"]
      })
    ).toEqual({});
    expect(
      valueAt({
        value: setup,
        path: ["outputAudioTranscription"]
      })
    ).toEqual({});
    expect(
      valueAt({
        value: setup,
        path: ["contextWindowCompression"]
      })
    ).toEqual({
      slidingWindow: {}
    });
  });

  it("setup resumes the earlier conversation when it has a handle", () => {
    expect(
      valueAt({
        value: parsed(setupMessage(options)),
        path: ["setup", "sessionResumption"]
      })
    ).toEqual({});
    const resumed = setupMessage({
      ...options,
      resumeHandle: resumeHandle("abc")
    });
    expect(
      valueAt({
        value: parsed(resumed),
        path: ["setup", "sessionResumption"]
      })
    ).toEqual({ handle: "abc" });
  });

  it("setup declares the voice tools as functions with typed parameters", () => {
    const declarations = valueAt({
      value: parsed(
        setupMessage({
          ...options,
          tools: VOICE_TOOLS
        })
      ),
      path: ["setup", "tools", 0, "functionDeclarations"]
    });
    const list = Array.isArray(declarations) ? declarations : [];
    const byName = new Map(
      list.map(declaration => [
        valueAt({
          value: declaration,
          path: ["name"]
        }),
        declaration
      ])
    );
    expect(new Set(byName.keys())).toEqual(new Set(VOICE_TOOLS.map(tool => tool.name)));
    const walkThrough = valueAt({
      value: byName.get("walk_through"),
      path: ["parameters"]
    });
    expect(
      valueAt({
        value: walkThrough,
        path: ["type"]
      })
    ).toBe("OBJECT");
    expect(
      valueAt({
        value: walkThrough,
        path: ["properties", "question", "type"]
      })
    ).toBe("STRING");
    expect(
      valueAt({
        value: walkThrough,
        path: ["required"]
      })
    ).toEqual(["question"]);
    const reply = valueAt({
      value: byName.get("reply"),
      path: ["parameters"]
    });
    expect(
      valueAt({
        value: reply,
        path: ["required"]
      })
    ).toEqual(["text"]);
    expect(
      valueAt({
        value: reply,
        path: ["properties", "to_pade", "type"]
      })
    ).toBe("BOOLEAN");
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
    const audio = valueAt({
      value: parsed(audioMessage(bytesToBase64(new Uint8Array([0, 0])))),
      path: ["realtimeInput", "audio"]
    });
    expect(
      valueAt({
        value: audio,
        path: ["mimeType"]
      })
    ).toBe("audio/pcm;rate=16000");
    expect(
      valueAt({
        value: audio,
        path: ["data"]
      })
    ).toBe("AAA=");
  });

  it("ends the audio stream", () => {
    expect(parsed(audioEndMessage())).toEqual({
      realtimeInput: {
        audioStreamEnd: true
      }
    });
  });

  it("sends context as a turn that does not ask for an answer, and a briefing as one that does", () => {
    expect(
      parsed(
        textMessage({
          text: "hello",
          isTurnComplete: false
        })
      )
    ).toEqual({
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
    expect(
      valueAt({
        value: parsed(
          textMessage({
            text: "hello",
            isTurnComplete: true
          })
        ),
        path: ["clientContent", "turnComplete"]
      })
    ).toBe(true);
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
