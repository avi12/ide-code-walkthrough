import { rm } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { getLocale } from "@/shared/src/i18n/index.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import type { VoiceAccent } from "@/shared/src/narration/speech/types.ts";
import { createVoiceCatalog } from "@/shared/src/narration/speech/voice-catalog.ts";
import { PROVIDER_NAMES } from "@/shared/src/narration/speech/voice-provider.ts";
import type { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { appFolder } from "@/shared/src/node/files/app-folder.ts";
import { readJson, writeJson } from "@/shared/src/node/files/json-file.ts";
import { DAY_MS, MINUTE_MS } from "@/shared/src/time.ts";

import { serverVoiceSchema } from "./server-voice.ts";
import type { ServerVoice } from "./server-voice.ts";

const FOLDER = appFolder();
/** How long a list is used before its company is asked again. */
const LIST_LIFETIME_MS = 30 * DAY_MS;

const keptListSchema = z.object({
  fetchedAt: z.number(),
  /** The language of its descriptions. */
  locale: z.string(),
  /** Whether it is the one the company shows to anybody, not the one of an account. */
  isPublic: z.boolean().default(false),
  voices: z.array(serverVoiceSchema).min(1)
});
type KeptList = z.infer<typeof keptListSchema>;

/** A company's own list of its voices, kept on disk for every IDE of this user. */
export interface VoiceListStore {
  /** Undefined when there is none to be had, and once nobody is signed in to a company that speaks for no one else. An old list is given all the same, and replaced behind it. */
  load(): Promise<ServerVoice[] | undefined>;
  /** Whether the sign-in the list came with is no longer good. One the listener let go of took its list along. */
  hasExpired(): Promise<boolean>;
  /** Puts a list just fetched in the place of the one before. */
  keep(voices: ServerVoice[]): Promise<void>;
  /** After a sign-out: the list goes with the account its voices need, and stays where they speak for anybody. */
  signedOut(): Promise<void>;
}

/** A voice nobody has said anything of yet: neither its company, nor its own sound. */
function isUndescribed({ description, accent }: ServerVoice) {
  return description === undefined && accent === undefined;
}

export function createVoiceListStore({
  provider,
  isSignedIn,
  fetch,
  fetchPublic,
  hearAccent,
  file = path.join(FOLDER, `${provider}-voices.json`)
}: {
  provider: VoiceProvider;
  /** For a company that speaks only to a signed-in listener: without a sign-in its list is no use. */
  isSignedIn?: () => Promise<boolean>;
  /** Asks the company, for descriptions in the listener's language if it has them; undefined when nobody is signed in. */
  fetch: () => Promise<ServerVoice[] | undefined>;
  /** Asks a company that shows a list to anybody for that one; an account's list is kept rather than it. */
  fetchPublic?: () => Promise<ServerVoice[] | undefined>;
  /** Listens to a voice its company has no words for, once; undefined when it could not be heard now. */
  hearAccent?: (voice: ServerVoice) => Promise<VoiceAccent | undefined>;
  file?: string;
}) {
  let triedAt = 0;
  let listenedAt = 0;
  let startedAt = 0;
  let starting: Promise<void> | undefined;

  async function read() {
    return keptListSchema.safeParse(await readJson(file)).data;
  }

  function write(value: KeptList) {
    return writeJson({
      file,
      value
    });
  }

  /** Adds what is heard of the voices without words; the ones that cannot be heard are asked another day. */
  async function listen(list: KeptList) {
    const isResting = Date.now() - listenedAt < DAY_MS;
    const isNeeded = hearAccent !== undefined && list.voices.some(isUndescribed);
    if (isResting || !isNeeded) {
      return;
    }

    listenedAt = Date.now();
    const voices: ServerVoice[] = [];
    try {
      for (const voice of list.voices) {
        const accent = isUndescribed(voice) ? await hearAccent(voice) : voice.accent;
        voices.push({
          ...voice,
          accent
        });
      }

      // Forgotten or replaced while it was listened to
      const isKept = (await read())?.fetchedAt === list.fetchedAt;
      if (isKept) {
        await write({
          ...list,
          voices
        });
      }
    } catch (error) {
      console.warn(`${PROVIDER_NAMES[provider]}'s voices could not be listened to`, error);
    }
  }

  async function replace({ voices, isPublic }: Pick<KeptList, "voices" | "isPublic">) {
    const before = await read();
    const list = {
      fetchedAt: Date.now(),
      locale: getLocale(),
      isPublic,
      voices: voices.map(voice => ({
        ...voice,
        accent: before?.voices.find(({ serverId }) => serverId === voice.serverId)?.accent
      }))
    } satisfies KeptList;
    await write(list);
    await listen(list);
  }

  function keep(voices: ServerVoice[]) {
    return replace({
      voices,
      isPublic: false
    });
  }

  /** The first list of a company that shows one to anybody, unless a sign-in brings its own in the meantime. */
  async function start() {
    try {
      const voices = await fetchPublic?.();
      const isNeeded = voices !== undefined && (await read()) === undefined;
      if (isNeeded) {
        await replace({
          voices,
          isPublic: true
        });
      }
    } catch (error) {
      console.warn(`${PROVIDER_NAMES[provider]}'s public list of voices could not be had`, error);
    }
  }

  /** Whoever asks within a minute shares one request, also one that failed. */
  function startOnce() {
    const isDue = Date.now() - startedAt >= MINUTE_MS;
    if (isDue) {
      startedAt = Date.now();
      starting = start();
    }

    return starting;
  }

  /** The kept list or, where there is none yet, the one the company shows to anybody. */
  async function readOrStart() {
    const kept = await read();
    const isStarting = kept === undefined && fetchPublic !== undefined;
    if (!isStarting) {
      return kept;
    }

    await startOnce();
    return read();
  }

  /** At most once a day in this process; a list that cannot be had leaves the one there is. */
  async function refresh() {
    const isResting = Date.now() - triedAt < DAY_MS;
    if (isResting) {
      return;
    }

    triedAt = Date.now();
    try {
      const ofAccount = await fetch();
      const kept = await read();
      const voices = ofAccount ?? (kept?.isPublic === true ? await fetchPublic?.() : undefined);
      const isKept = voices !== undefined && kept !== undefined;
      if (isKept) {
        await replace({
          voices,
          isPublic: ofAccount === undefined
        });
      }
    } catch (error) {
      console.warn(`${PROVIDER_NAMES[provider]}'s voices were not listed again`, error);
    }
  }

  return {
    async load() {
      const kept = await readOrStart();
      const isUsable = kept !== undefined && ((await isSignedIn?.()) ?? true);
      if (!isUsable) {
        return undefined;
      }

      const isDue = Date.now() - kept.fetchedAt > LIST_LIFETIME_MS || kept.locale !== getLocale();
      void (isDue ? refresh() : listen(kept));
      return kept.voices;
    },
    async hasExpired() {
      const isSignedOut = isSignedIn !== undefined && !(await isSignedIn());
      return isSignedOut && (await read()) !== undefined;
    },
    keep,
    async signedOut() {
      if (isSignedIn === undefined) {
        return;
      }

      listenedAt = 0;
      await rm(file, { force: true });
    }
  } satisfies VoiceListStore;
}

/** The voice of a company's list that speaks for a saved `name`, the one the pickers show; undefined without a list. */
export function spokenVoice({ voices = [], name }: { voices: readonly ServerVoice[] | undefined; name: VoiceName }) {
  const inUse = createVoiceCatalog({
    voices,
    signedIn: []
  }).voiceInUse(name);
  return voices.find(({ shortName }) => shortName === inUse);
}
