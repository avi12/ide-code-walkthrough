import { PROVIDER_NAMES } from "@ide-code-walkthrough/shared";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import type { SignInRequest, tellAccount } from "@ide-code-walkthrough/shared/node";
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import type { VoiceListing } from "@/shared/src/narration/index.ts";
import { GOOGLE_VOICES } from "@/shared/src/testing/google-voices.ts";
import { DEFAULT_VOICE } from "@/shared/src/walkthrough/model/brands.ts";
import { fakeNarration } from "@/vscode/test/support.ts";
import { fake } from "@/vscode/test/vscode-mock.ts";
import { svgUri } from "@/vscode/utils/host/svg-uri.ts";
import { chooseNarrationVoice } from "@/vscode/utils/host/voice-command.ts";

/** One of the voices Claude's sign-in brings. */
const CLAUDE_VOICE = {
  shortName: brand<VoiceName>("claude-airy"),
  locale: "en"
} as const;

const { voices: MICROSOFT_VOICES } = await fakeNarration().voices();
const WITH_GOOGLE: VoiceListing = {
  voices: [...MICROSOFT_VOICES, ...GOOGLE_VOICES],
  signedIn: []
};
const GOOGLE_SIGNED_IN: VoiceListing = {
  ...WITH_GOOGLE,
  signedIn: ["google"]
};

/** The picker's ports over one listing, and another once an account is signed in or out, with what they are asked. */
function setUp({
  listing = {
    voices: MICROSOFT_VOICES,
    signedIn: []
  },
  later = listing
}: {
  listing?: VoiceListing;
  later?: VoiceListing;
} = {}) {
  const saved: string[] = [];
  const signIns: SignInRequest[] = [];
  const signOuts: string[] = [];
  return {
    saved,
    signIns,
    signOuts,
    ports: {
      voices: () => Promise.resolve(signIns.length + signOuts.length === 0 ? listing : later),
      current: () => DEFAULT_VOICE,
      signIn(request: SignInRequest) {
        signIns.push(request);
        return Promise.resolve({ kind: "signedIn" as const });
      },
      signOut(provider: string) {
        signOuts.push(provider);
        return Promise.resolve({ kind: "signedOut" as const });
      },
      tellAccount({ onAccount }: Parameters<typeof tellAccount>[0]) {
        onAccount({
          label: "ada@example.com",
          avatar: "<svg/>"
        });
        return Promise.resolve();
      },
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

/** Presses a button of Google's row, by its place there. */
function pressAccountButton(place: number) {
  fake.quickPickAnswers.push(([, item]) => ({
    item,
    button: z.object({ buttons: z.array(z.unknown()) }).parse(item).buttons[place]
  }));
}

beforeEach(() => {
  fake.reset();
});

describe("the voice picker", () => {
  it("says so when the picked provider's voices cannot be had", async () => {
    const { ports, saved } = setUp({
      listing: {
        voices: [],
        signedIn: []
      }
    });
    fake.quickPickAnswers.push(items => items[0]);
    expect(await chooseNarrationVoice(ports)).toBeUndefined();
    expect(fake.recorded.warnings).toEqual([translate("voices_unavailable", PROVIDER_NAMES.microsoft)]);
    expect(saved).toEqual([]);
  });

  it("signs in to a provider that needs it once it is picked, then lists its voices", async () => {
    const { ports, signIns } = setUp({
      later: {
        voices: [...MICROSOFT_VOICES, CLAUDE_VOICE],
        signedIn: ["claude"]
      }
    });
    fake.quickPickAnswers.push(items => items[2]);
    await chooseNarrationVoice(ports);
    expect(signIns).toMatchObject([{ provider: "claude" }]);
    // It has voices of one language, so none is asked for
    expect(fake.recorded.quickPicks).toHaveLength(2);
    expect(fake.recorded.quickPicks[1]?.items).toHaveLength(1);
    expect(fake.recorded.warnings).toEqual([]);
  });

  it("asks no one to sign in for Google's voices, and lets who wants its newest list", async () => {
    const { ports, signIns } = setUp({ listing: WITH_GOOGLE });
    fake.quickPickAnswers.push(items => items[1]);
    await chooseNarrationVoice(ports);
    expect(signIns).toEqual([]);
    // Google's voices read any language, so none is asked for
    expect(fake.recorded.quickPicks[1]?.items).toHaveLength(GOOGLE_VOICES.length);

    pressAccountButton(0);
    await chooseNarrationVoice(ports);
    expect(signIns).toMatchObject([
      {
        provider: "google",
        isAnotherAccount: false
      }
    ]);
  });

  it("signs in with another account from a company's row, then lists its voices", async () => {
    const { ports, signIns } = setUp({ listing: GOOGLE_SIGNED_IN });
    pressAccountButton(0);
    await chooseNarrationVoice(ports);
    expect(signIns).toEqual([
      {
        provider: "google",
        isAnotherAccount: true
      }
    ]);
    expect(fake.recorded.quickPicks[1]?.items).toHaveLength(GOOGLE_VOICES.length);
  });

  it("disconnects a company from its row and shows the list again without its account", async () => {
    const { ports, signOuts } = setUp({
      listing: GOOGLE_SIGNED_IN,
      later: WITH_GOOGLE
    });
    pressAccountButton(1);
    fake.quickPickAnswers.push(() => undefined);
    await chooseNarrationVoice(ports);
    expect(signOuts).toEqual(["google"]);
    const [, google] = fake.recorded.quickPicks[1]?.items ?? [];
    expect(google).toMatchObject({ buttons: [{ tooltip: translate("sign_in", "Google") }] });
  });

  it("says who is signed in, with their picture on the button that changes who that is", async () => {
    const { ports } = setUp({ listing: GOOGLE_SIGNED_IN });
    fake.quickPickAnswers.push(() => undefined);
    await chooseNarrationVoice(ports);
    const [microsoft, google] = fake.recorded.quickPicks[0]?.items ?? [];
    expect(microsoft).not.toHaveProperty("detail");
    expect(google).toMatchObject({
      detail: translate("voices_signed_in_as", "ada@example.com"),
      buttons: [{ iconPath: svgUri("<svg/>") }, {}]
    });
  });

  it("saves nothing when a list is dismissed", async () => {
    const { ports, saved } = setUp();
    fake.quickPickAnswers.push(() => undefined);
    expect(await chooseNarrationVoice(ports)).toBeUndefined();
    fake.quickPickAnswers.push(items => items[0]);
    expect(await chooseNarrationVoice(ports)).toBeUndefined();
    expect(saved).toEqual([]);
  });

  it("marks the provider in use", async () => {
    fake.quickPickAnswers.push(() => undefined);
    await chooseNarrationVoice(setUp().ports);
    expect(fake.recorded.quickPicks[0]?.items[0]).toMatchObject({ description: translate("voice_in_use") });
  });
});
