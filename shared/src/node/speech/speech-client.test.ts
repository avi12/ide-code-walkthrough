import { describe, expect, it } from "vitest";

import type { SpeechEvent } from "./protocol.ts";
import { parseSpeechEvent } from "./protocol.ts";
import { createSpeechClient } from "./speech-client.ts";
import type { SpawnSpeech, SpeechProcess } from "./speech-process.ts";
import { speechFileName } from "./speech-process.ts";

/** A process that records what it was sent and lets the test speak for it. */
function fakeProcess() {
  const written: string[] = [];
  const lineListeners: ((line: string) => void)[] = [];
  const exitListeners: ((reason: string) => void)[] = [];
  let isClosed = false;
  const process = {
    writeLine(line) {
      written.push(line);
    },
    close() {
      isClosed = true;
    },
    onLine(listener) {
      lineListeners.push(listener);
    },
    onExit(listener) {
      exitListeners.push(listener);
    }
  } satisfies SpeechProcess;
  return {
    process,
    written,
    get isClosed() {
      return isClosed;
    },
    say(line: string) {
      for (const listener of lineListeners) {
        listener(line);
      }
    },
    exit(reason: string) {
      for (const listener of exitListeners) {
        listener(reason);
      }
    }
  };
}

function clientWith(fakes: ReturnType<typeof fakeProcess>[]) {
  const events: SpeechEvent[] = [];
  const stray: string[] = [];
  const spawns: Parameters<SpawnSpeech>[0][] = [];
  const client = createSpeechClient({
    binary: "/plugin/native/speech-to-text",
    modelFolder: "/data/speech",
    onEvent: event => events.push(event),
    onStrayLine: line => stray.push(line),
    spawn(call) {
      spawns.push(call);
      const next = fakes[spawns.length - 1];
      if (next === undefined) {
        throw new Error("no binary");
      }

      return next.process;
    }
  });
  return {
    client,
    events,
    stray,
    spawns
  };
}

describe("SpeechClient", () => {
  it("starts the engine on the first command and reuses it", () => {
    const fake = fakeProcess();
    const { client, spawns } = clientWith([fake]);
    expect(client.send({ type: "start" })).toEqual({ kind: "sent" });
    expect(client.send({ type: "stop" })).toEqual({ kind: "sent" });
    expect(spawns).toEqual([
      {
        binary: "/plugin/native/speech-to-text",
        modelFolder: "/data/speech"
      }
    ]);
    expect(fake.written.map(line => JSON.parse(line))).toEqual([{ type: "start" }, { type: "stop" }]);
  });

  it("parses events and sets aside lines that are not", () => {
    const fake = fakeProcess();
    const { client, events, stray } = clientWith([fake]);
    client.send({ type: "start" });
    fake.say('{"type":"listening"}');
    fake.say('{"type":"level","value":0.4}');
    fake.say('{"type":"transcript","text":"hello","language":"en"}');
    fake.say('{"type":"level","value":7}');
    fake.say("not json");
    expect(events).toEqual([
      { type: "listening" },
      {
        type: "level",
        value: 0.4
      },
      {
        type: "transcript",
        text: "hello",
        language: "en"
      }
    ]);
    expect(stray).toEqual(['{"type":"level","value":7}', "not json"]);
  });

  it("reports an engine that exits, and starts a new one for the next command", () => {
    const first = fakeProcess();
    const second = fakeProcess();
    const { client, events, spawns } = clientWith([first, second]);
    client.send({ type: "start" });
    first.exit("crashed");
    first.exit("crashed again");
    expect(events).toEqual([
      {
        type: "error",
        kind: "engineUnavailable",
        message: "crashed"
      }
    ]);
    client.send({ type: "start" });
    expect(spawns).toHaveLength(2);
    expect(second.written).toHaveLength(1);
  });

  it("answers unavailable when the engine cannot start", () => {
    const { client } = clientWith([]);
    expect(client.send({ type: "start" })).toEqual({
      kind: "unavailable",
      reason: "no binary"
    });
  });

  it("cancels and closes the engine when disposed, without reporting its exit", () => {
    const fake = fakeProcess();
    const { client, events } = clientWith([fake]);
    client.send({ type: "start" });
    client.dispose();
    fake.exit("closed");
    expect(fake.isClosed).toBe(true);
    expect(JSON.parse(fake.written.at(-1) ?? "")).toEqual({ type: "cancel" });
    expect(events).toEqual([]);
  });
});

describe("the speech protocol", () => {
  it("knows every event the binary writes", () => {
    expect(parseSpeechEvent('{"type":"modelProgress","receivedBytes":5,"totalBytes":10}')).toEqual({
      type: "modelProgress",
      receivedBytes: 5,
      totalBytes: 10
    });
    expect(parseSpeechEvent('{"type":"transcribing"}')).toEqual({ type: "transcribing" });
    expect(parseSpeechEvent('{"type":"transcript","text":"","language":null}')).toEqual({
      type: "transcript",
      text: "",
      language: null
    });
    expect(parseSpeechEvent('{"type":"error","kind":"microphoneBlocked","message":"no"}')).toEqual({
      type: "error",
      kind: "microphoneBlocked",
      message: "no"
    });
    expect(parseSpeechEvent('{"type":"error","kind":"somethingNew","message":"no"}')).toBeUndefined();
  });

  it("names the binary per platform", () => {
    expect(speechFileName("win32")).toBe("speech-to-text.exe");
    expect(speechFileName("darwin")).toBe("speech-to-text");
    expect(speechFileName("linux")).toBe("speech-to-text");
  });
});
