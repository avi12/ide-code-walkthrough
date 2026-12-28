import { translate } from "@ide-code-walkthrough/shared/i18n";
import { beforeEach, describe, expect, it } from "vitest";

import type { VoiceListing } from "@/shared/src/narration/index.ts";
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
        save(voice: string) {
          saved.push(voice);
          return Promise.resolve();
        }
      }
    };
  }

  it("says so when the voice list cannot be had", async () => {
    const { ports: unavailable, saved } = ports(
      Promise.resolve({
        voices: [],
        unavailable: ["microsoft"]
      })
    );
    expect(await chooseNarrationVoice(unavailable)).toBeUndefined();
    expect(fake.recorded.warnings).toEqual([voicesUnavailable("microsoft")]);
    expect(saved).toEqual([]);
  });

  it("offers a company that needs a sign-in as a row, and lists its voices once signed in", async () => {
    const { voices } = await fakeNarration().voices();
    const signedIn: string[] = [];
    fake.quickPickAnswers.push(items => items.at(-1));
    await chooseNarrationVoice({
      ...ports().ports,
      voices: () =>
        Promise.resolve({
          voices,
          unavailable: signedIn.length === 0 ? ["google"] : []
        }),
      signIn(provider) {
        signedIn.push(provider);
        return Promise.resolve({ kind: "signedIn" });
      }
    });
    expect(
      fieldOf({
        item: fake.recorded.quickPicks[0]?.items.at(-1),
        key: "label"
      })
    ).toBe(translate("voices_sign_in", "Google"));
    expect(signedIn).toEqual(["google"]);
    expect(fake.recorded.quickPicks).toHaveLength(2);
    expect(fake.recorded.warnings).toEqual([]);
  });

  it("still offers the voices of the company that answered", async () => {
    const { voices } = await fakeNarration().voices();
    const { ports: picker } = ports(
      Promise.resolve({
        voices,
        unavailable: ["microsoft"]
      })
    );
    await chooseNarrationVoice(picker);
    expect(fake.recorded.warnings).toEqual([voicesUnavailable("microsoft")]);
    expect(fake.recorded.quickPicks).toHaveLength(1);
  });

  it("saves nothing when either list is dismissed", async () => {
    const { ports: picker, saved } = ports();
    expect(await chooseNarrationVoice(picker)).toBeUndefined();
    fake.quickPickAnswers.push(items => items[0]);
    expect(await chooseNarrationVoice(picker)).toBeUndefined();
    expect(saved).toEqual([]);
  });

  it("lists the current voice's language first, marked", async () => {
    const { ports: picker } = ports();
    await chooseNarrationVoice(picker);
    expect(
      fieldOf({
        item: fake.recorded.quickPicks[0]?.items[0],
        key: "description"
      })
    ).toBe("current · Microsoft");
  });
});
