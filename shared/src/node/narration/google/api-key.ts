import path from "node:path";

import { z } from "zod";

import { appFolder } from "@/shared/src/node/files/app-folder.ts";
import { readJson, writeJson } from "@/shared/src/node/files/json-file.ts";

import { fetchGeminiPage } from "./gemini-page.ts";
import type { FetchPage } from "./gemini-page.ts";

const KEY_IN_PAGE = /"VVlN6d":"([^"]+)"/;

const googleApiKeySchema = z
  .string()
  .regex(/^[\w-]+$/)
  .brand<"GoogleApiKey">();
export type GoogleApiKey = z.infer<typeof googleApiKeySchema>;

/** The seam tests fake: where the key is kept between two starts. */
export interface KeptKey {
  load(): Promise<unknown>;
  save(key: GoogleApiKey): Promise<void>;
}

function keptIn(file: string) {
  return {
    load: () => readJson(file),
    save: key =>
      writeJson({
        file,
        value: key
      })
  } satisfies KeptKey;
}

function keyIn(page = "") {
  return googleApiKeySchema.safeParse(KEY_IN_PAGE.exec(page)?.[1]).data;
}

/**
 * The key the speech service answers to: the Gemini web app's own, which every copy of its public page carries. It is
 * read from there, so neither the repository nor a build holds a copy, and kept on disk, so that Google is asked for its
 * page only once and the voices go on when it refuses it. A key Google changes is picked up by itself.
 */
export function createApiKeySource({
  fetchPage = fetchGeminiPage,
  kept = keptIn(path.join(appFolder(), "google-speech-key.json"))
}: {
  fetchPage?: FetchPage;
  kept?: KeptKey;
} = {}) {
  let known: Promise<GoogleApiKey | undefined> | undefined;

  /** Whoever reads the page for something else spares the request for the key in it. */
  async function fetchAndKeep() {
    const page = await fetchPage();
    const key = keyIn(page);
    if (key !== undefined) {
      await kept.save(key);
    }

    return page;
  }

  /** The kept key, which another IDE may have renewed, unless it is the `stale` one: the page's then. */
  async function find(stale?: GoogleApiKey) {
    const key = googleApiKeySchema.safeParse(await kept.load()).data;
    const isGood = key !== undefined && key !== stale;
    return isGood ? key : keyIn(await fetchAndKeep());
  }

  /** Requests made at once share one look for it. One that brought nothing is not remembered. */
  async function read(stale?: GoogleApiKey) {
    known ??= find(stale);
    let key: GoogleApiKey | undefined;
    try {
      key = await known;
    } finally {
      if (key === undefined) {
        known = undefined;
      }
    }
    return key;
  }

  return {
    fetchPage: fetchAndKeep,
    read: () => read(),
    /** The key after `stale` got no answer; undefined when the page still carries that one. */
    async readAnother(stale: GoogleApiKey) {
      const isStillKnown = (await known) === stale;
      if (isStillKnown) {
        known = undefined;
      }

      const key = await read(stale);
      return key === stale ? undefined : key;
    }
  };
}
export type ApiKeySource = ReturnType<typeof createApiKeySource>;

/** The one of this process. */
export const googleKeys = createApiKeySource();
