import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import { createEdgeEngine, createNarrationEngines, createNarrationService } from "@ide-code-walkthrough/shared/node";
import type { OpenSocket } from "@ide-code-walkthrough/shared/node";
import { CONFIG_KEYS } from "@ide-code-walkthrough/shared/settings";
import { describe, expect, it, vi } from "vitest";

import { configPorts } from "@/jetbrains/src/config/config-ports.ts";
import type { ConfigValues } from "@/jetbrains/src/config/config-ports.ts";
import { createSettingsForm } from "@/jetbrains/src/settings/settings-form.ts";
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

const LISTED_VOICES =
  '[{"ShortName":"en-GB-HollieNeural","Locale":"en-GB","Gender":"Female"},' +
  '{"ShortName":"en-GB-OliverNeural","Locale":"en-GB","Gender":"Male"}]';

/** A host and its Settings page over one settings document, as the plugin wires them, and a recording voice service. */
function wiredPlugin() {
  const gateway = recordingGateway();
  let document: ConfigValues = {
    values: {
      agent: "ollama"
    }
  };
  const config = configPorts({
    get: () => document,
    set(change) {
      document = change;
    }
  });
  const fake = fakePorts({
    backend: fakeBackend({ answer: WALKTHROUGH_ANSWER }),
    values: {}
  });
  const host = createCoreHost({
    ports: {
      ...fake.ports,
      config,
      options: {
        ...fake.ports.options,
        narration: createNarrationService({
          ...createNarrationEngines(),
          microsoft: createEdgeEngine({
            openSocket: gateway.open,
            fetchVoiceText: () =>
              Promise.resolve({
                status: 200,
                body: LISTED_VOICES
              })
          })
        })
      }
    }
  });
  const form = createSettingsForm({
    config,
    voices: () => host.narrationVoices(),
    signInToVoices: () => Promise.resolve({ kind: "signedIn" }),
    preview: text => host.previewVoice(text),
    apiKeys: () => host.apiKeys,
    onKeysChanged: () => Promise.resolve(),
    offeredAgents: () => Promise.resolve([]),
    agentIcon: () => undefined,
    logosLoaded: () => Promise.resolve(),
    onLogosChange: () => () => {},
    registryAgents: () => Promise.resolve([]),
    installAgent: () => Promise.resolve(),
    addedAgents: {
      names: () => [],
      remove: () => Promise.resolve()
    }
  });
  return {
    gateway,
    fake,
    host,
    form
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
          narration: createNarrationService({
            ...createNarrationEngines(),
            microsoft: createEdgeEngine({
              openSocket: gateway.open,
              fetchVoiceText: () =>
                Promise.resolve({
                  status: 200,
                  body: '[{"ShortName":"en-GB-OliverNeural","Locale":"en-GB","Gender":"Male"}]'
                })
            })
          })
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

  it("speaks the preview and the step in the voice the Settings page saved", async () => {
    const { gateway, fake, host, form } = wiredPlugin();
    host.handle({ type: "ready" });
    host.handle({
      type: "ask",
      text: "How does login work?"
    });
    await vi.waitFor(() => expect(fake.stepMessages.length).toBeGreaterThan(0));

    for (const voice of ["en-GB-OliverNeural", "en-GB-HollieNeural"]) {
      gateway.voices.length = 0;
      await form.change({
        key: CONFIG_KEYS.NARRATION_VOICE,
        value: voice
      });
      expect((await form.preview(`Hello from ${voice}.`)).kind).toBe("ready");
      host.handle({ type: "narrate" });
      await vi.waitFor(() => expect(gateway.voices).toHaveLength(2));
      expect(gateway.voices).toEqual([voice, voice]);
    }
    host.dispose();
  });
});
