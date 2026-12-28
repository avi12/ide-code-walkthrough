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

  it("offers to sign in to a company whose voices need it, instead of warning about the connection", async () => {
    const { voices } = await fakeNarration().voices();
    const { ports: picker } = ports(
      Promise.resolve({
        voices,
        unavailable: ["claude"]
      })
    );
    await chooseNarrationVoice(picker);
    expect(fake.recorded.warnings).toEqual([]);
    expect(fake.recorded.info).toEqual([translate("voices_sign_in_note", "Claude")]);
  });

  it("still offers the voices of the company that answered", async () => {
    const { voices } = await fakeNarration().voices();
    const { ports: picker } = ports(
      Promise.resolve({
        voices,
        unavailable: ["google"]
      })
    );
    await chooseNarrationVoice(picker);
    expect(fake.recorded.warnings).toEqual([voicesUnavailable("google")]);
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
