import { homedir } from "node:os";
import path from "node:path";

import { z } from "zod";

import { getLocale } from "@/shared/src/i18n/index.ts";
import { VoiceListKind } from "@/shared/src/narration/speech/types.ts";
import type { VoiceListResult } from "@/shared/src/narration/speech/types.ts";
import { PROVIDER_NAMES } from "@/shared/src/narration/speech/voice-provider.ts";
import type { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { DAY_MS, readJson, writeJson } from "@/shared/src/node/files/json-file.ts";
import { signedOutReason } from "@/shared/src/node/narration/voice-client.ts";

import { serverVoiceSchema } from "./server-voice.ts";
import type { ServerVoice } from "./server-voice.ts";

const FOLDER = path.join(homedir(), ".ide-code-walkthrough");
/** How long a list is used before its company is asked again. */
const LIST_LIFETIME_MS = 30 * DAY_MS;

const keptListSchema = z.object({
  fetchedAt: z.number(),
  /** The language of its descriptions. */
  locale: z.string(),
  voices: z.array(serverVoiceSchema).min(1)
});
type KeptList = z.infer<typeof keptListSchema>;

/** A company's own list of its voices, kept on disk for every IDE of this user. */
export interface VoiceListStore {
  /** Undefined until there is one. An old list is given all the same, and replaced behind it. */
  load(): Promise<ServerVoice[] | undefined>;
  /** Puts a list just fetched in the place of the one before. */
  keep(voices: ServerVoice[]): Promise<void>;
}

export function createVoiceListStore({
  provider,
  fetch,
  file = path.join(FOLDER, `${provider}-voices.json`)
}: {
  provider: VoiceProvider;
  /** Asks the company, for descriptions in `locale` if it has them; undefined when nobody is signed in. */
  fetch: (locale: string) => Promise<ServerVoice[] | undefined>;
  file?: string;
}) {
  let triedAt = 0;

  function keep(voices: ServerVoice[]) {
    return writeJson({
      file,
      value: {
        fetchedAt: Date.now(),
        locale: getLocale(),
        voices
      } satisfies KeptList
    });
  }

  /** At most once a day in this process; a list that cannot be had leaves the one there is. */
  async function refresh() {
    const isResting = Date.now() - triedAt < DAY_MS;
    if (isResting) {
      return;
    }

    triedAt = Date.now();
    try {
      const voices = await fetch(getLocale());
      if (voices !== undefined) {
        await keep(voices);
      }
    } catch (error) {
      console.warn(`${PROVIDER_NAMES[provider]}'s voices were not listed again`, error);
    }
  }

  return {
    async load() {
      const { data: kept } = keptListSchema.safeParse(await readJson(file));
      if (kept === undefined) {
        return undefined;
      }

      const isDue = Date.now() - kept.fetchedAt > LIST_LIFETIME_MS || kept.locale !== getLocale();
      if (isDue) {
        void refresh();
      }

      return kept.voices;
    },
    keep
  } satisfies VoiceListStore;
}

/** A kept list as a client answers it: with none, the listener is offered to sign in. */
export function listResult({ provider, voices }: { provider: VoiceProvider; voices: ServerVoice[] | undefined }) {
  return (
    voices === undefined
      ? {
          kind: VoiceListKind.FAILED,
          reason: signedOutReason(provider)
        }
      : {
          kind: VoiceListKind.VOICES,
          voices
        }
  ) satisfies VoiceListResult;
}
