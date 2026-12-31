import { describe, expect, it, vi } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { SynthesisKind } from "@/shared/src/narration/speech/types.ts";
import type { ServerVoiceId } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

import { createApiKeySource } from "./api-key.ts";
import type { GoogleApiKey, KeptKey } from "./api-key.ts";
import type { FetchPage } from "./gemini-page.ts";
import { createGoogleSpeech } from "./speech.ts";

const first = brand<GoogleApiKey>("first-key");
const second = brand<GoogleApiKey>("second-key");

function pageWith(key: GoogleApiKey) {
  return `{"VVlN6d":"${key}"}`;
}

/** What two IDEs of one listener share. */
function memory(initial?: GoogleApiKey) {
  let key: unknown = initial;
  return {
    load: () => Promise.resolve(key),
    save(found) {
      key = found;
      return Promise.resolve();
    }
  } satisfies KeptKey;
}

describe("the key of Google's speech service", () => {
  it("is asked for once, and then kept for the next start", async () => {
    const fetchPage = vi.fn<FetchPage>(() => Promise.resolve(pageWith(first)));
    const kept = memory();
    const keys = createApiKeySource({
      fetchPage,
      kept
    });
    expect(await Promise.all([keys.read(), keys.read()])).toEqual([first, first]);
    const afterRestart = createApiKeySource({
      fetchPage,
      kept
    });
    expect(await afterRestart.read()).toBe(first);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("comes along with a page read for the list of voices", async () => {
    const fetchPage = vi.fn<FetchPage>(() => Promise.resolve(pageWith(first)));
    const keys = createApiKeySource({
      fetchPage,
      kept: memory()
    });
    expect(await keys.fetchPage()).toBe(pageWith(first));
    expect(await keys.read()).toBe(first);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("is read from the page again once it is no good, unless another IDE has done so", async () => {
    const fetchPage = vi.fn<FetchPage>(() => Promise.resolve(pageWith(second)));
    const kept = memory(first);
    const [one, other] = [0, 1].map(() =>
      createApiKeySource({
        fetchPage,
        kept
      })
    );
    expect(await Promise.all([one?.read(), other?.read()])).toEqual([first, first]);
    expect(await one?.readAnother(first)).toBe(second);
    expect(await other?.readAnother(first)).toBe(second);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("says that Google checks for robots, and looks again the next time", async () => {
    const reason = translate("voices_robot_check");
    const fetchPage = vi.fn<FetchPage>(() => Promise.reject(new Error(reason)));
    const say = createGoogleSpeech({
      openChannel: () => Promise.reject(new Error("not reached")),
      keys: createApiKeySource({
        fetchPage,
        kept: memory()
      })
    });
    const request = {
      text: "Hello",
      voice: brand<ServerVoiceId>("a-voice")
    };
    const failed = {
      kind: SynthesisKind.FAILED,
      reason: translate("narration_google_failed", reason)
    };
    expect(await say(request)).toEqual(failed);
    expect(await say(request)).toEqual(failed);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });
});
