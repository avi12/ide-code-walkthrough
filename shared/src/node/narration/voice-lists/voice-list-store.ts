import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { z } from "zod";

import { getLocale } from "@/shared/src/i18n/index.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { VoiceListKind } from "@/shared/src/narration/speech/types.ts";
import type { VoiceAccent, VoiceListResult } from "@/shared/src/narration/speech/types.ts";
import { createVoiceCatalog } from "@/shared/src/narration/speech/voice-catalog.ts";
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
  /** Undefined until there is one, and once nobody is signed in to a company that speaks for no one else. An old list is given all the same, and replaced behind it. */
  load(): Promise<ServerVoice[] | undefined>;
  /** Puts a list just fetched in the place of the one before. */
  keep(voices: ServerVoice[]): Promise<void>;
  /** Goes with the sign-in it was asked for with. */
  forget(): Promise<void>;
}

/** A voice nobody has said anything of yet: neither its company, nor its own sound. */
function isUndescribed({ description, accent }: ServerVoice) {
  return description === undefined && accent === undefined;
}

export function createVoiceListStore({
  provider,
  isSignedIn = () => Promise.resolve(true),
  fetch,
  hearAccent,
  file = path.join(FOLDER, `${provider}-voices.json`)
}: {
  provider: VoiceProvider;
  /** For a company that speaks only to a signed-in listener: without a sign-in its list is no use. */
  isSignedIn?: () => Promise<boolean>;
  /** Asks the company, for descriptions in `locale` if it has them; undefined when nobody is signed in. */
  fetch: (locale: string) => Promise<ServerVoice[] | undefined>;
  /** Listens to a voice its company has no words for, once; undefined when it could not be heard now. */
  hearAccent?: (voice: ServerVoice) => Promise<VoiceAccent | undefined>;
  file?: string;
}) {
  let triedAt = 0;
  let listenedAt = 0;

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

  async function keep(voices: ServerVoice[]) {
    const before = await read();
    const list = {
      fetchedAt: Date.now(),
      locale: getLocale(),
      voices: voices.map(voice => ({
        ...voice,
        accent: before?.voices.find(({ serverId }) => serverId === voice.serverId)?.accent
      }))
    } satisfies KeptList;
    await write(list);
    await listen(list);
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
      const isKept = voices !== undefined && (await read()) !== undefined;
      if (isKept) {
        await keep(voices);
      }
    } catch (error) {
      console.warn(`${PROVIDER_NAMES[provider]}'s voices were not listed again`, error);
    }
  }

  return {
    async load() {
      const kept = await read();
      const isUsable = kept !== undefined && (await isSignedIn());
      if (!isUsable) {
        return undefined;
      }

      const isDue = Date.now() - kept.fetchedAt > LIST_LIFETIME_MS || kept.locale !== getLocale();
      void (isDue ? refresh() : listen(kept));
      return kept.voices;
    },
    keep,
    async forget() {
      listenedAt = 0;
      await rm(file, { force: true });
    }
  } satisfies VoiceListStore;
}

/** The voice of a kept list that speaks for a saved `name`, the one the pickers show; undefined without a list. */
export async function spokenVoice({ voices, name }: { voices: Pick<VoiceListStore, "load">; name: VoiceName }) {
  const listed = (await voices.load()) ?? [];
  const inUse = createVoiceCatalog({
    voices: listed,
    unavailable: []
  }).voiceInUse(name);
  return listed.find(({ shortName }) => shortName === inUse);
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
