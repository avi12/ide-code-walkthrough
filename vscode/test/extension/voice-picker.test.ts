import { translate } from "@ide-code-walkthrough/shared/i18n";
import type { SignInRequest } from "@ide-code-walkthrough/shared/node";
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import type { VoiceListing } from "@/shared/src/narration/index.ts";
import { GOOGLE_VOICES } from "@/shared/src/testing/google-voices.ts";
import { DEFAULT_VOICE } from "@/shared/src/walkthrough/model/brands.ts";
import { fakeNarration } from "@/vscode/test/support.ts";
import { fake, fieldOf } from "@/vscode/test/vscode-mock.ts";
import { chooseNarrationVoice, voicesUnavailable } from "@/vscode/utils/host/voice-command.ts";

/** One of the voices Claude's sign-in brings. */
const CLAUDE_VOICE = {
  shortName: brand<VoiceName>("claude-airy"),
  locale: "en"
} as const;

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
        signOut: () => Promise.resolve({ kind: "signedOut" as const }),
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
        signedIn: []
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
      signedIn: []
    };
    const listed: VoiceListing = {
      voices: [...voices, CLAUDE_VOICE],
      signedIn: ["claude"]
    };
    const signedIn: string[] = [];
    fake.quickPickAnswers.push(items => items[2]);
    await chooseNarrationVoice({
      ...ports().ports,
      voices: () => Promise.resolve(signedIn.length === 0 ? signedOut : listed),
      signIn({ provider }) {
        signedIn.push(provider);
        return Promise.resolve({ kind: "signedIn" });
      }
    });
    expect(signedIn).toEqual(["claude"]);
    // It has voices of one language, so none is asked for
    expect(fake.recorded.quickPicks).toHaveLength(2);
    expect(fake.recorded.quickPicks[1]?.items).toHaveLength(1);
    expect(fake.recorded.warnings).toEqual([]);
  });

  /** Presses a button of Google's row, by its place there. */
  function pressAccountButton(place: number) {
    fake.quickPickAnswers.push(([, item]) => ({
      item,
      button: z.object({ buttons: z.array(z.unknown()) }).parse(item).buttons[place]
    }));
  }

  it("asks no one to sign in for Google's voices, and lets who wants its newest list", async () => {
    const { voices } = await fakeNarration().voices();
    const asked: SignInRequest[] = [];
    const google = {
      ...ports(
        Promise.resolve({
          voices: [...voices, ...GOOGLE_VOICES],
          signedIn: []
        })
      ).ports,
      signIn(request: SignInRequest) {
        asked.push(request);
        return Promise.resolve({ kind: "signedIn" as const });
      }
    };
    fake.quickPickAnswers.push(items => items[1]);
    await chooseNarrationVoice(google);
    expect(asked).toEqual([]);
    // Google's voices read any language, so none is asked for
    expect(fake.recorded.quickPicks[1]?.items).toHaveLength(GOOGLE_VOICES.length);

    pressAccountButton(0);
    await chooseNarrationVoice(google);
    expect(asked).toMatchObject([
      {
        provider: "google",
        isAnotherAccount: false
      }
    ]);
  });

  it("signs in with another account from a company's row, then lists its voices", async () => {
    const { voices } = await fakeNarration().voices();
    const asked: SignInRequest[] = [];
    pressAccountButton(0);
    await chooseNarrationVoice({
      ...ports(
        Promise.resolve({
          voices: [...voices, ...GOOGLE_VOICES],
          signedIn: ["google"]
        })
      ).ports,
      signIn(request) {
        asked.push(request);
        return Promise.resolve({ kind: "signedIn" });
      }
    });
    expect(asked).toEqual([
      {
        provider: "google",
        isAnotherAccount: true
      }
    ]);
    expect(fake.recorded.quickPicks[1]?.items).toHaveLength(GOOGLE_VOICES.length);
  });

  it("disconnects a company from its row and shows the list again without its account", async () => {
    const { voices } = await fakeNarration().voices();
    const signedOut: string[] = [];
    pressAccountButton(1);
    fake.quickPickAnswers.push(() => undefined);
    await chooseNarrationVoice({
      ...ports().ports,
      voices: () =>
        Promise.resolve(
          signedOut.length === 0
            ? {
                voices: [...voices, ...GOOGLE_VOICES],
                signedIn: ["google"]
              }
            : {
                voices: [...voices, ...GOOGLE_VOICES],
                signedIn: []
              }
        ),
      signOut(provider) {
        signedOut.push(provider);
        return Promise.resolve({ kind: "signedOut" });
      }
    });
    expect(signedOut).toEqual(["google"]);
    const [, google] = fake.recorded.quickPicks[1]?.items ?? [];
    expect(google).toMatchObject({ buttons: [{ tooltip: translate("sign_in", "Google") }] });
  });

  it("saves nothing when a list is dismissed", async () => {
    const { ports: picker, saved } = ports();
    fake.quickPickAnswers.push(() => undefined);
    expect(await chooseNarrationVoice(picker)).toBeUndefined();
    fake.quickPickAnswers.push(items => items[0]);
    expect(await chooseNarrationVoice(picker)).toBeUndefined();
    expect(saved).toEqual([]);
  });

  it("marks the provider in use", async () => {
    const { ports: picker } = ports();
    fake.quickPickAnswers.push(() => undefined);
    await chooseNarrationVoice(picker);
    expect(
      fieldOf({
        item: fake.recorded.quickPicks[0]?.items[0],
        key: "description"
      })
    ).toBe(translate("voice_in_use"));
  });
});
