import { GeminiApiKey, liveModel, liveVoice } from "@ide-code-walkthrough/shared/voice";
import type { LiveSocket, SocketHandlers } from "@ide-code-walkthrough/shared/voice";
import { describe, expect, it } from "vitest";

import type { LiveSettings } from "@/vscode/src/settings/settings-model.ts";

import { ApiKeyVoiceEngine, MISSING_KEY } from "./api-key-voice-engine.ts";
import type { KeyLookup } from "./gemini-keys.ts";
import { fakeWalkthrough, turnOf } from "./test-support.ts";
import type { AudioHandlers, DeviceOpening, VoiceAudio } from "./voice-engine.ts";

const settings: LiveSettings = {
  engine: "apiKey",
  model: liveModel("gemini-test") as LiveSettings["model"],
  voice: liveVoice("Kore") as LiveSettings["voice"],
  language: "en"
};

const found = (): KeyLookup => ({
  kind: "found",
  key: new GeminiApiKey("secret"),
  source: "environment"
});

class FakeSocket implements LiveSocket {
  readonly sent: string[] = [];
  isClosed = false;
  constructor(
    readonly url: string,
    readonly handlers: SocketHandlers
  ) {}
  send(text: string): void {
    this.sent.push(text);
  }
  close(): void {
    this.isClosed = true;
  }
}

class FakeAudio implements VoiceAudio {
  handlers: AudioHandlers | undefined;
  opening: DeviceOpening = { kind: "opened" };
  /** When set, `open` waits for it, as a page that is slow to open the microphone. */
  hold: Promise<void> | undefined;
  readonly played: string[] = [];
  flushed = 0;
  closed = 0;
  open(handlers: AudioHandlers): Promise<DeviceOpening> {
    this.handlers = handlers;
    return (this.hold ?? Promise.resolve()).then(() => this.opening);
  }
  play(pcm: string): void {
    this.played.push(pcm);
  }
  flush(): void {
    this.flushed += 1;
  }
  close(): void {
    this.closed += 1;
  }
}

const settle = async (): Promise<void> => {
  await new Promise(resolve => setTimeout(resolve, 0));
};

const setUp = (lookup: KeyLookup = found()) => {
  const walkthrough = fakeWalkthrough();
  const audio = new FakeAudio();
  const sockets: FakeSocket[] = [];
  const warnings: string[] = [];
  let changes = 0;
  const engine = new ApiKeyVoiceEngine({
    keys: {
      lookup: () => Promise.resolve(lookup)
    },
    settings: () => settings,
    walkthrough,
    audio,
    openSocket(url, handlers) {
      const socket = new FakeSocket(url, handlers);
      sockets.push(socket);
      return socket;
    },
    onChange() {
      changes += 1;
    },
    warn: message => warnings.push(message)
  });
  const socket = (): FakeSocket => {
    const [first] = sockets;
    if (first === undefined) {
      throw new Error("no socket");
    }

    return first;
  };
  const connect = async (): Promise<FakeSocket> => {
    engine.start();
    await settle();
    socket().handlers.onOpen();
    socket().handlers.onMessage('{"setupComplete":{}}');
    return socket();
  };
  return {
    engine,
    walkthrough,
    audio,
    sockets,
    warnings,
    socket,
    connect,
    changes: () => changes
  };
};

const parsed = (text: string | undefined): unknown => JSON.parse(text ?? "null");

describe("ApiKeyVoiceEngine", () => {
  it("connects, listens, and tells Gemini quietly which step is on screen", async () => {
    const { engine, connect } = setUp();
    engine.start();
    expect(engine.current.state).toBe("CONNECTING");
    const socket = await connect();
    expect(engine.current.state).toBe("LISTENING");
    const [setup, brief] = socket.sent.map(parsed);
    expect(setup).toHaveProperty("setup.model", "models/gemini-test");
    expect(brief).toMatchObject({
      clientContent: {
        turnComplete: false
      }
    });
    expect(socket.url).toContain("key=secret");
  });

  it("fails without a key, and says how to add one", async () => {
    const { engine, warnings, sockets } = setUp({ kind: "missing" });
    engine.start();
    await settle();
    expect(engine.current).toMatchObject({
      state: "ERROR",
      error: MISSING_KEY
    });
    expect(warnings).toEqual([`Voice session: ${MISSING_KEY}`]);
    expect(sockets).toHaveLength(0);
  });

  it("fails when the devices cannot open, before it connects", async () => {
    const { engine, audio, sockets } = setUp();
    audio.opening = {
      kind: "unavailable",
      reason: "No microphone found."
    };
    engine.start();
    await settle();
    expect(engine.current).toMatchObject({
      state: "ERROR",
      error: "No microphone found."
    });
    expect(sockets).toHaveLength(0);
  });

  it("sends mic audio to Gemini and plays what it says", async () => {
    const { audio, connect } = setUp();
    const socket = await connect();
    audio.handlers?.onMicrophone("AAA=");
    expect(parsed(socket.sent.at(-1))).toMatchObject({
      realtimeInput: {
        audio: {
          data: "AAA="
        }
      }
    });
    socket.handlers.onMessage(
      JSON.stringify({
        serverContent: {
          modelTurn: {
            parts: [
              {
                inlineData: {
                  data: "BBB="
                }
              }
            ]
          }
        }
      })
    );
    expect(audio.played).toEqual(["BBB="]);
    socket.handlers.onMessage('{"serverContent":{"interrupted":true}}');
    expect(audio.flushed).toBe(1);
  });

  it("shows captions, closing the line at the end of the turn, and the speaking state", async () => {
    const { engine, audio, connect } = setUp();
    const socket = await connect();
    socket.handlers.onMessage('{"serverContent":{"inputTranscription":{"text":"hi"}}}');
    socket.handlers.onMessage('{"serverContent":{"outputTranscription":{"text":"hello"},"turnComplete":true}}');
    expect(engine.current.captions).toEqual([
      {
        speaker: "USER",
        text: "hi",
        isOpen: false
      },
      {
        speaker: "GEMINI",
        text: "hello",
        isOpen: false
      }
    ]);
    audio.handlers?.onSpeaking(true);
    expect(engine.current.state).toBe("SPEAKING");
    audio.handlers?.onSpeaking(false);
    expect(engine.current.state).toBe("LISTENING");
  });

  it("runs Gemini's function calls on the walkthrough and answers them", async () => {
    const { walkthrough, connect } = setUp();
    const socket = await connect();
    socket.handlers.onMessage(
      '{"toolCall":{"functionCalls":[{"id":"c1","name":"next_step"},{"id":"c2","name":"walk_through","args":{"question":"How?"}}]}}'
    );
    expect(walkthrough.current.cursor?.stepIndex).toBe(1);
    expect(walkthrough.asked).toEqual(["How?"]);
    const response = parsed(socket.sent.at(-1));
    expect(response).toMatchObject({
      toolResponse: {
        functionResponses: [{ id: "c1" }, { id: "c2" }]
      }
    });
  });

  it("briefs a step the user clicks to quietly, but not one a tool call already described", async () => {
    const { walkthrough, connect } = setUp();
    const socket = await connect();
    const before = socket.sent.length;
    walkthrough.next();
    expect(parsed(socket.sent[before])).toMatchObject({
      clientContent: {
        turnComplete: false
      }
    });
    socket.handlers.onMessage('{"toolCall":{"functionCalls":[{"id":"c1","name":"previous_step"}]}}');
    expect(socket.sent).toHaveLength(before + 2);
  });

  it("says a new walkthrough out loud", async () => {
    const { walkthrough, connect } = setUp();
    const socket = await connect();
    walkthrough.store.update(snapshot => ({
      ...snapshot,
      turns: [
        ...snapshot.turns,
        {
          id: turnOf(2),
          role: "agent",
          text: "No walkthrough for that",
          walkthrough: undefined
        }
      ]
    }));
    expect(parsed(socket.sent.at(-1))).toMatchObject({
      clientContent: {
        turnComplete: true
      }
    });
  });

  it("ends after the goodbye has been spoken", async () => {
    const { engine, audio, connect } = setUp();
    const socket = await connect();
    socket.handlers.onMessage('{"toolCall":{"functionCalls":[{"id":"c1","name":"end_voice_session"}]}}');
    audio.handlers?.onSpeaking(true);
    expect(engine.current.state).toBe("SPEAKING");
    audio.handlers?.onSpeaking(false);
    expect(engine.current.state).toBe("IDLE");
    expect(socket.isClosed).toBe(true);
    expect(audio.closed).toBe(1);
  });

  it("stop closes the socket and the devices, and ignores what arrives afterwards", async () => {
    const { engine, audio, connect } = setUp();
    const socket = await connect();
    engine.stop();
    expect(engine.current.state).toBe("IDLE");
    expect(socket.isClosed).toBe(true);
    expect(audio.closed).toBe(1);
    socket.handlers.onMessage('{"serverContent":{"outputTranscription":{"text":"late"}}}');
    expect(engine.current.captions).toEqual([]);
  });

  it("a stop while the devices open closes them when they arrive", async () => {
    const { engine, audio, sockets } = setUp();
    let release = (): void => undefined;
    audio.hold = new Promise(resolve => {
      release = resolve;
    });
    engine.start();
    await settle();
    engine.stop();
    release();
    await settle();
    expect(sockets).toHaveLength(0);
    expect(audio.closed).toBe(1);
  });

  it("a rejected setup points at the key and the model", async () => {
    const { engine, socket, warnings } = setUp();
    engine.start();
    await settle();
    socket().handlers.onOpen();
    socket().handlers.onClose(1007, "API key not valid");
    expect(engine.current.state).toBe("ERROR");
    expect(engine.current.error).toContain("API key not valid");
    expect(engine.current.error).toContain("check the API key");
    expect(warnings).toHaveLength(1);
  });

  it("never puts the key in its status or its warnings", async () => {
    const { engine, socket, warnings } = setUp();
    engine.start();
    await settle();
    socket().handlers.onClose(1006, "");
    expect(JSON.stringify([engine.current, warnings])).not.toContain("secret");
  });

  it("starting while active does nothing", async () => {
    const { engine, sockets } = setUp();
    engine.start();
    engine.start();
    await settle();
    expect(sockets).toHaveLength(1);
  });
});
