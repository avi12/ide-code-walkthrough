import { z } from "zod";

import { HttpMethod, HttpOutcomeKind, HttpStatus, send } from "@/shared/src/agent/api/transports/http.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { fail, ok } from "@/shared/src/brand.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { voiceNameSchema } from "@/shared/src/model.ts";
import { DESCRIPTION_SEPARATOR, voiceGenderSchema } from "@/shared/src/narration/speech/types.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";
import { serverVoiceSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import { createVoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import type { VoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { EDGE_USER_AGENT, TRUSTED_CLIENT_TOKEN, VOICES_URL } from "./constants.ts";

const VOICE_LIST_TIMEOUT_MS = 10_000;

/** One entry of Microsoft's voice list, under the field names it documents. */
const listedVoiceSchema = z
  .object({
    ShortName: voiceNameSchema,
    Locale: z.string(),
    Gender: voiceGenderSchema.optional().catch(undefined),
    VoiceTag: z
      .object({ VoicePersonalities: z.array(z.string().trim().min(1)).min(1) })
      .optional()
      .catch(undefined)
  })
  .transform(listed =>
    serverVoiceSchema.parse({
      serverId: listed.ShortName,
      shortName: listed.ShortName,
      locale: listed.Locale,
      gender: listed.Gender,
      description: listed.VoiceTag?.VoicePersonalities.join(DESCRIPTION_SEPARATOR)
    })
  );

/** An entry without a name or a locale is skipped. */
const voiceListSchema = z
  .array(listedVoiceSchema.nullable().catch(null))
  .transform(entries => entries.filter(entry => entry !== null));

export function parseVoiceList(body: string) {
  const list = voiceListSchema.safeParse(parseJson(body));
  return list.success ? ok(list.data) : fail("The voice list is not an array");
}

export type FetchText = (request: { url: string; userAgent: string }) => Promise<{
  status: number;
  body: string;
}>;

async function fetchText({ url, userAgent }: Parameters<FetchText>[0]) {
  const outcome = await send({
    url,
    method: HttpMethod.GET,
    headers: {
      "User-Agent": userAgent
    },
    timeoutMs: VOICE_LIST_TIMEOUT_MS,
    retry: RETRY_POLICIES.request
  });
  if (outcome.kind !== HttpOutcomeKind.RESPONSE) {
    throw new Error(translate("error_unreachable", new URL(url).host));
  }

  return outcome;
}

async function fetchVoices(fetchVoiceText: FetchText) {
  const query = new URLSearchParams({ trustedclienttoken: TRUSTED_CLIENT_TOKEN });
  const response = await fetchVoiceText({
    url: `${VOICES_URL}?${query}`,
    userAgent: EDGE_USER_AGENT
  });
  if (response.status !== HttpStatus.OK) {
    throw new Error(`status ${response.status}`);
  }

  const parsed = parseVoiceList(response.body);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }

  return parsed.value;
}

/** Microsoft's list, kept like the other companies'. It answers anybody, so the first one needs no sign-in. */
export function createMicrosoftVoices({
  fetchVoiceText = fetchText,
  ...place
}: {
  fetchVoiceText?: FetchText;
  file?: string;
} = {}) {
  const store = createVoiceListStore({
    provider: VoiceProvider.MICROSOFT,
    fetch: () => fetchVoices(fetchVoiceText),
    ...place
  });
  return {
    async load() {
      const kept = await store.load();
      if (kept !== undefined) {
        return kept;
      }

      const voices = await fetchVoices(fetchVoiceText);
      await store.keep(voices);
      return voices;
    }
  } satisfies Pick<VoiceListStore, "load">;
}

/** The one list of this process. */
export const microsoftVoices = createMicrosoftVoices();
