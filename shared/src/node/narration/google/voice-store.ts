import { homedir } from "node:os";
import path from "node:path";

import { z } from "zod";

import { getLocale } from "@/shared/src/i18n/index.ts";
import { DAY_MS, readJson, writeJson } from "@/shared/src/node/files/json-file.ts";
import { readSignedIn, signInInBrowser } from "@/shared/src/node/narration/browser-sign-in.ts";

import { GOOGLE_SIGN_IN_URL, googleVoiceSchema, readGoogleVoices } from "./voice-list.ts";
import type { GoogleVoice } from "./voice-list.ts";

const VOICES_FILE = path.join(homedir(), ".ide-code-walkthrough", "google-voices.json");
/** How long a list is used before Google is asked again. */
const LIST_LIFETIME_MS = 30 * DAY_MS;

const keptListSchema = z.object({
  fetchedAt: z.number(),
  /** The language of its descriptions. */
  locale: z.string(),
  voices: z.array(googleVoiceSchema).min(1)
});
type KeptList = z.infer<typeof keptListSchema>;

/** Google's list of its voices, kept on disk for every IDE of this user. */
export interface GoogleVoiceStore {
  /** Undefined until the listener has signed in. An old list is given all the same, and replaced behind it. */
  load(): Promise<GoogleVoice[] | undefined>;
  signIn(signal?: AbortSignal): Promise<void>;
}

/** Where the list comes from, the seam tests fake; `fetch` answers undefined when nobody is signed in. */
export interface GoogleVoiceSource {
  signIn(request: { locale: string; signal?: AbortSignal | undefined }): Promise<GoogleVoice[]>;
  fetch(locale: string): Promise<GoogleVoice[] | undefined>;
}

const geminiPage = {
  signIn: ({ locale, signal }) =>
    signInInBrowser({
      url: GOOGLE_SIGN_IN_URL,
      read: devtools =>
        readGoogleVoices({
          devtools,
          locale
        }),
      signal
    }),
  fetch: locale =>
    readSignedIn(devtools =>
      readGoogleVoices({
        devtools,
        locale
      })
    )
} satisfies GoogleVoiceSource;

export function createGoogleVoiceStore({
  file = VOICES_FILE,
  source = geminiPage
}: {
  file?: string;
  source?: GoogleVoiceSource;
} = {}) {
  let triedAt = 0;

  function keep({ voices, locale }: Omit<KeptList, "fetchedAt">) {
    return writeJson({
      file,
      value: {
        fetchedAt: Date.now(),
        locale,
        voices
      } satisfies KeptList
    });
  }

  /** At most once a day in this process; a list that cannot be had leaves the one there is. */
  async function refresh(locale: string) {
    const isResting = Date.now() - triedAt < DAY_MS;
    if (isResting) {
      return;
    }

    triedAt = Date.now();
    try {
      const voices = await source.fetch(locale);
      if (voices !== undefined) {
        await keep({
          voices,
          locale
        });
      }
    } catch (error) {
      console.warn("Google's voices were not listed again", error);
    }
  }

  return {
    async load() {
      const { data: kept } = keptListSchema.safeParse(await readJson(file));
      if (kept === undefined) {
        return undefined;
      }

      const locale = getLocale();
      const isDue = Date.now() - kept.fetchedAt > LIST_LIFETIME_MS || kept.locale !== locale;
      if (isDue) {
        void refresh(locale);
      }

      return kept.voices;
    },
    async signIn(signal?: AbortSignal) {
      const locale = getLocale();
      await keep({
        voices: await source.signIn({
          locale,
          signal
        }),
        locale
      });
    }
  } satisfies GoogleVoiceStore;
}

/** The one store of this process: the sign-in saves into it and the voices read from it. */
export const googleVoiceStore = createGoogleVoiceStore();
