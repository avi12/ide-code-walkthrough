import { z } from "zod";

import { HttpMethod, HttpOutcomeKind, HttpStatus, send } from "@/shared/src/agent/api/transports/http.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";

const PAGE_URL = "https://gemini.google.com/app";
const PAGE_TIMEOUT_MS = 10_000;
const KEY_IN_PAGE = /"VVlN6d":"([^"]+)"/;

const googleApiKeySchema = z
  .string()
  .regex(/^[\w-]+$/)
  .brand<"GoogleApiKey">();
export type GoogleApiKey = z.infer<typeof googleApiKeySchema>;

/** The seam tests fake: Gemini's page as text, or undefined when it cannot be had. */
export type FetchPage = () => Promise<string | undefined>;

async function fetchGeminiPage() {
  const outcome = await send({
    url: PAGE_URL,
    method: HttpMethod.GET,
    headers: {},
    timeoutMs: PAGE_TIMEOUT_MS,
    retry: RETRY_POLICIES.request
  });
  const isPage = outcome.kind === HttpOutcomeKind.RESPONSE && outcome.status === HttpStatus.OK;
  return isPage ? outcome.body : undefined;
}

/**
 * The key the speech service answers to: the Gemini web app's own, which every copy of its public page carries. It is
 * read from there when a Google voice first speaks, so neither the repository nor a build holds a copy, a listener of
 * Microsoft's voices never asks Google for anything, and a key Google changes is picked up by itself.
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
