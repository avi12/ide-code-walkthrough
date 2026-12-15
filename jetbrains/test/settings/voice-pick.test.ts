import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import { createEdgeEngine, createNarrationService } from "@ide-code-walkthrough/shared/node";
import type { OpenSocket } from "@ide-code-walkthrough/shared/node";
import { CONFIG_KEYS } from "@ide-code-walkthrough/shared/settings";
import { describe, expect, it } from "vitest";

import { fakeBackend, fakePorts, WALKTHROUGH_ANSWER } from "@/jetbrains/test/fakes.ts";

/** A gateway that answers each request with one audio frame and records the voice its SSML names. */
function recordingGateway() {
  const voices: string[] = [];
  function open({ handlers }: Parameters<OpenSocket>[0]) {
    setTimeout(() => handlers.onOpen(), 0);
    return {
      send(text: string) {
        const voice = /<voice name='([^']+)'>/.exec(text)?.[1];
        if (voice === undefined) {
          return;
        }

        voices.push(voice);
        const header = new TextEncoder().encode("Path:audio\r\n");
        const frame = new Uint8Array(2 + header.length + 1);
        new DataView(frame.buffer).setUint16(0, header.length);
        frame.set(header, 2);
        frame.set([voice.length], 2 + header.length);
        setTimeout(() => {
          handlers.onBinary(frame);
          handlers.onText("Path:turn.end\r\n\r\n{}");
        }, 0);
      },
      close: () => undefined
    };
  }
  return {
    voices,
    open
  };
}

describe("picking a narration voice", () => {
  it("previews in each voice picked", async () => {
    const gateway = recordingGateway();
    const values: Record<string, unknown> = { agent: "ollama" };
    const fake = fakePorts({
      backend: fakeBackend({ answer: WALKTHROUGH_ANSWER }),
      values
    });
    const host = createCoreHost({
      ports: {
        ...fake.ports,
        options: {
          ...fake.ports.options,
          narration: createNarrationService(
            createEdgeEngine({
              openSocket: gateway.open,
              fetchVoiceText: () =>
                Promise.resolve({
                  status: 200,
                  body: '[{"ShortName":"en-GB-OliverNeural","Locale":"en-GB","Gender":"Male"}]'
                })
            })
          )
        }
      }
    });
    for (const voice of ["en-GB-SoniaNeural", "en-GB-RyanNeural", "en-GB-OliverNeural"]) {
      await fake.ports.config.writer.update(CONFIG_KEYS.NARRATION_VOICE, voice);
      const outcome = await host.previewVoice("Hello! This is how I read your code walkthrough.");
      expect(outcome.kind).toBe("ready");
    }
    expect(gateway.voices).toEqual(["en-GB-SoniaNeural", "en-GB-RyanNeural", "en-GB-OliverNeural"]);
  });
});
