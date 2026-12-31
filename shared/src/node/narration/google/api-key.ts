import { z } from "zod";

import { fetchGeminiPage } from "./gemini-page.ts";
import type { FetchPage } from "./gemini-page.ts";

const KEY_IN_PAGE = /"VVlN6d":"([^"]+)"/;

const googleApiKeySchema = z
  .string()
  .regex(/^[\w-]+$/)
  .brand<"GoogleApiKey">();
export type GoogleApiKey = z.infer<typeof googleApiKeySchema>;

/**
 * The key the speech service answers to: the Gemini web app's own, which every copy of its public page carries. It is
 * read from there when a Google voice first speaks, so neither the repository nor a build holds a copy, and
 * a key Google changes is picked up by itself.
 */
export function createApiKeySource(fetchPage: FetchPage = fetchGeminiPage) {
  let known: Promise<GoogleApiKey | undefined> | undefined;

  async function readFromPage() {
    const [, key] = KEY_IN_PAGE.exec((await fetchPage()) ?? "") ?? [];
    return googleApiKeySchema.safeParse(key).data;
  }

  /** Requests made at once share one page. */
  async function read() {
    known ??= readFromPage();
    const key = await known;
    if (key === undefined) {
      known = undefined;
    }

    return key;
  }

  return {
    read,
    /** The key after `stale` got no answer; undefined when the page still carries that one. */
    async readAnother(stale: GoogleApiKey) {
      const isStillKnown = (await known) === stale;
      if (isStillKnown) {
        known = undefined;
      }

      const key = await read();
      return key === stale ? undefined : key;
    }
  };
}
