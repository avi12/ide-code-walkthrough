import { describe, expect, it, vi } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { NoticeOffer } from "@/shared/src/host/host-ports.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { NORMAL_RATE } from "@/shared/src/narration/index.ts";
import type { NarrationRequest, SynthesisOutcome } from "@/shared/src/narration/index.ts";
import type { NarrationService, SignInResult } from "@/shared/src/node/index.ts";

import { createVoiceAccounts } from "./voice-accounts.ts";

const CLAUDE_VOICE = brand<VoiceName>("claude-airy");
const STAND_IN = "en-US-AvaMultilingualNeural";
const EXPIRED = {
  kind: "signInExpired",
  reason: "Your sign-in to Anthropic has expired"
} satisfies SynthesisOutcome;
const SPOKEN = {
  kind: "spoken",
  clip: {
    mimeType: "audio/mpeg",
    audio: new Uint8Array(1),
    words: []
  }
} satisfies SynthesisOutcome;

/** A listener with a voice of Claude's, whose texts come to `claude`; Microsoft always speaks. */
function setup({
  claude = EXPIRED,
  names = ["en-US-AriaNeural", "fr-FR-VivienneMultilingualNeural", STAND_IN],
  signedIn = { kind: "signedIn" }
}: {
  claude?: SynthesisOutcome;
  names?: readonly string[];
  signedIn?: SignInResult;
} = {}) {
  const readBy: string[] = [];
  const offers: NoticeOffer[] = [];
  const warn = vi.fn();
  const signInTo = vi.fn(() => Promise.resolve(signedIn));
  const accounts = createVoiceAccounts({
    narration: {
      narrate({ voice }) {
        readBy.push(voice);
        return Promise.resolve(voice === CLAUDE_VOICE ? claude : SPOKEN);
      },
      voices: () =>
        Promise.resolve({
          voices: names.map(name => ({
            shortName: brand<VoiceName>(name),
            locale: name.slice(0, "en-US".length)
          })),
          signedIn: []
        }),
      forgetClips() {}
    } satisfies NarrationService,
    notifier: {
      warn,
      offer(offer) {
        offers.push(offer);
      }
    },
    signInTo
  });
  function read(text: string) {
    return accounts.narrate({
      text,
      voice: CLAUDE_VOICE,
      rate: NORMAL_RATE
    } satisfies NarrationRequest);
  }
  return {
    accounts,
    read,
    readBy,
    offers,
    warn,
    signInTo
  };
}

describe("a voice whose sign-in has expired", () => {
  it("gives way to a Microsoft one that reads any language, and the listener is told once", async () => {
    const { read, readBy, offers } = setup();
    expect(await read("One")).toEqual(SPOKEN);
    expect(await read("Two")).toEqual(SPOKEN);
    expect(readBy).toEqual([CLAUDE_VOICE, STAND_IN, CLAUDE_VOICE, STAND_IN]);
    expect(offers).toMatchObject([
      {
        message: "Your sign-in to Anthropic has expired. A Microsoft voice is reading in the meantime.",
        action: "Sign in to Anthropic"
      }
    ]);
  });

  it("gives way to the default voice when Microsoft's list could not be had", async () => {
    const { read, readBy } = setup({ names: [] });
    await read("One");
    expect(readBy).toEqual([CLAUDE_VOICE, "en-US-AriaNeural"]);
  });

  it("is signed in to again only from the notice, which comes back if it expires again", async () => {
    const { read, offers, signInTo, warn } = setup();
    await read("One");
    expect(signInTo).not.toHaveBeenCalled();
    offers[0]?.run();
    await vi.waitFor(() => expect(signInTo).toHaveBeenCalledWith(expect.objectContaining({ provider: "claude" })));
    await read("Two");
    expect(offers).toHaveLength(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it("says why signing in again did not finish, unless the host has closed", async () => {
    const failed = {
      signedIn: {
        kind: "failed",
        message: "the window closed"
      }
    } as const;
    const open = setup(failed);
    await open.read("One");
    open.offers[0]?.run();
    await vi.waitFor(() => expect(open.warn).toHaveBeenCalledWith("the window closed"));
    const closed = setup(failed);
    await closed.read("One");
    closed.accounts.dispose();
    closed.offers[0]?.run();
    await closed.read("Two");
    expect(closed.warn).not.toHaveBeenCalled();
  });
});

describe("any other failure", () => {
  it("moves the text to no other company", async () => {
    const failure = {
      kind: "failed",
      reason: "Sign in to Anthropic to use its voices"
    } satisfies SynthesisOutcome;
    const { read, readBy, offers } = setup({ claude: failure });
    expect(await read("One")).toEqual(failure);
    expect(readBy).toEqual([CLAUDE_VOICE]);
    expect(offers).toEqual([]);
  });
});
