import { translate } from "@ide-code-walkthrough/shared/i18n";
import { beforeEach, describe, expect, it } from "vitest";

import type { VoiceListing } from "@/shared/src/narration/index.ts";
import { GOOGLE_VOICES } from "@/shared/src/testing/google-voices.ts";
import { DEFAULT_VOICE } from "@/shared/src/walkthrough/model/brands.ts";
import { fakeNarration } from "@/vscode/test/support.ts";
import { fake, fieldOf } from "@/vscode/test/vscode-mock.ts";
import { chooseNarrationVoice, voicesUnavailable } from "@/vscode/utils/host/voice-command.ts";

beforeEach(() => {
  fake.reset();
});

describe("the voice picker", () => {
  function ports(voices: Promise<VoiceListing> = fakeNarration().voices()) {
    const saved: string[] = [];
    return {
      saved,
      ports: {
        voices: () => voices,
        current: () => DEFAULT_VOICE,
        signIn: () => Promise.resolve({ kind: "signedIn" as const }),
        logo: () => ({
          id: "logo",
          dataUrl: `data:image/svg+xml;base64,${btoa('<svg viewBox="0 0 1 1"><path fill="currentColor"/></svg>')}`
        }),
        save(voice: string) {
          saved.push(voice);
          return Promise.resolve();
        }
      }
    };
  }

  it("says so when the picked provider's voices cannot be had", async () => {
    const { ports: unavailable, saved } = ports(
      Promise.resolve({
        voices: [],
        unavailable: ["microsoft"]
      })
    );
    fake.quickPickAnswers.push(items => items[0]);
    expect(await chooseNarrationVoice(unavailable)).toBeUndefined();
    expect(fake.recorded.warnings).toEqual([voicesUnavailable("microsoft")]);
    expect(saved).toEqual([]);
  });

  it("signs in to a provider that needs it once it is picked, then lists its voices", async () => {
    const { voices } = await fakeNarration().voices();
    const signedOut: VoiceListing = {
      voices,
      unavailable: ["google"]
    };
    const listed: VoiceListing = {
      voices: [...voices, ...GOOGLE_VOICES],
      unavailable: []
    };
    const signedIn: string[] = [];
    fake.quickPickAnswers.push(items => items[1]);
    await chooseNarrationVoice({
      ...ports().ports,
      voices: () => Promise.resolve(signedIn.length === 0 ? signedOut : listed),
      signIn(provider) {
        signedIn.push(provider);
        return Promise.resolve({ kind: "signedIn" });
      }
    });
    expect(signedIn).toEqual(["google"]);
    // Google's voices read any language, so none is asked for
    expect(fake.recorded.quickPicks).toHaveLength(2);
    expect(fake.recorded.quickPicks[1]?.items).toHaveLength(GOOGLE_VOICES.length);
    expect(fake.recorded.warnings).toEqual([]);
  });

  it("saves nothing when a list is dismissed", async () => {
    const { ports: picker, saved } = ports();
    expect(await chooseNarrationVoice(picker)).toBeUndefined();
    fake.quickPickAnswers.push(items => items[0]);
    expect(await chooseNarrationVoice(picker)).toBeUndefined();
    expect(saved).toEqual([]);
  });

  it("marks the provider in use", async () => {
    const { ports: picker } = ports();
    await chooseNarrationVoice(picker);
    expect(
      fieldOf({
        item: fake.recorded.quickPicks[0]?.items[0],
        key: "description"
      })
    ).toBe(translate("voice_in_use"));
  });
});
