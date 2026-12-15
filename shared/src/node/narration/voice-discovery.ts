// Voices Read Aloud's own list no longer names but that it still speaks in: the Azure catalog's voices, each tried
// once with a word of speech, the verdicts kept on disk for a week.
import path from "node:path";

import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { catalogPageSchema, parseCatalogPage, VOICE_CATALOG_URL } from "@/shared/src/narration/index.ts";
import type { CatalogPage, Voice } from "@/shared/src/narration/index.ts";
import { DAY_MS, readJson, writeJson } from "@/shared/src/node/model-icons/logo-store.ts";

const WEEK_MS = 7 * DAY_MS;
/** Probes at once: few enough not to look like a flood to the gateway. */
const PROBE_CONCURRENCY = 4;
const HTTP_OK = 200;
const FILE_NAME = "narration-voices.json";

export const ProbeVerdict = {
  SPEAKS: "speaks",
  REFUSED: "refused",
  /** Offline, dropped, timed out: tried again on the next pass, never kept. */
  UNKNOWN: "unknown"
} as const;

export type ProbeVerdict = (typeof ProbeVerdict)[keyof typeof ProbeVerdict];

/** A test synthesis in `voice`. */
export type ProbeVoice = (voice: VoiceName) => Promise<ProbeVerdict>;

/** Fetches the catalog page. */
export type FetchCatalogPage = (url: string) => Promise<CatalogPage>;

const keptVoiceSchema = z.object({
  shortName: z.string().transform(name => brand<VoiceName>(name)),
  locale: z.string(),
  gender: z.string()
});

/** The file: the catalog as last fetched and a verdict per voice tried. */
export const voiceDiscoveryFileSchema = z.object({
  catalog: z
    .object({
      fetchedAt: z.number(),
      voices: z.array(keptVoiceSchema)
    })
    .optional(),
  verdicts: z.record(
    z.string(),
    z.object({
      verdict: z.enum([ProbeVerdict.SPEAKS, ProbeVerdict.REFUSED]),
      checkedAt: z.number()
    })
  )
});

type DiscoveryFile = z.infer<typeof voiceDiscoveryFileSchema>;

/**
 * Where the verdicts are kept in `folder`.
 *
 * @param folder - The host's cache folder.
 * @returns The file's path.
 * @example
 *   voiceDiscoveryFile("/cache"); // "/cache/narration-voices.json"
 */
export function voiceDiscoveryFile(folder: string) {
  return path.join(folder, FILE_NAME);
}

/** Runs `work` on each item, at most `limit` at a time. */
async function eachBounded<T>({
  items,
  limit,
  work
}: {
  items: readonly T[];
  limit: number;
  work: (item: T) => Promise<void>;
}) {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const item = items.at(next);
      next += 1;

      if (item !== undefined) {
        await work(item);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

export interface VoiceDiscovery {
  /** The verified voices not in `listed`, as known now, without touching the network. */
  extra(listed: readonly Voice[]): Promise<readonly Voice[]>;
  /** Fetches the catalog when stale and tries each unlisted voice without a fresh verdict; never rejects. */
  refresh(listed: readonly Voice[]): Promise<void>;
}

/** The voices found beyond Read Aloud's list, kept in `file`. */
export function createVoiceDiscovery({
  file,
  fetchPage,
  probe,
  now = () => Date.now()
}: {
  file: string;
  fetchPage: FetchCatalogPage;
  probe: ProbeVoice;
  now?: () => number;
}) {
  let state: Promise<DiscoveryFile> | undefined;

  function load() {
    state ??= readJson(file).then(value => {
      const parsed = voiceDiscoveryFileSchema.safeParse(value);
      return parsed.success
        ? parsed.data
        : {
            verdicts: {}
          };
    });
    return state;
  }

  async function catalogVoices(kept: DiscoveryFile) {
    const isFresh = kept.catalog !== undefined && now() - kept.catalog.fetchedAt < WEEK_MS;
    if (isFresh) {
      return kept.catalog?.voices ?? [];
    }

    try {
      const page = catalogPageSchema.parse(await fetchPage(VOICE_CATALOG_URL));
      const voices = page.status === HTTP_OK ? parseCatalogPage(page.body) : [];
      if (voices.length > 0) {
        kept.catalog = {
          fetchedAt: now(),
          voices
        };
      }
    } catch (error) {
      console.warn(`${VOICE_CATALOG_URL} could not be read`, error);
    }
    return kept.catalog?.voices ?? [];
  }

  function unlisted({ voices, listed }: { voices: readonly Voice[]; listed: readonly Voice[] }) {
    const names = new Set<string>(listed.map(voice => voice.shortName));
    return voices.filter(voice => !names.has(voice.shortName));
  }

  async function extra(listed: readonly Voice[]) {
    const kept = await load();
    return unlisted({
      voices: kept.catalog?.voices ?? [],
      listed
    }).filter(voice => kept.verdicts[voice.shortName]?.verdict === ProbeVerdict.SPEAKS);
  }

  async function refresh(listed: readonly Voice[]) {
    const kept = await load();
    const candidates = unlisted({
      voices: await catalogVoices(kept),
      listed
    });
    const due = candidates.filter(voice => {
      const verdict = kept.verdicts[voice.shortName];
      return verdict === undefined || now() - verdict.checkedAt >= WEEK_MS;
    });
    await eachBounded({
      items: due,
      limit: PROBE_CONCURRENCY,
      async work(voice) {
        const verdict = await probe(voice.shortName).catch(() => ProbeVerdict.UNKNOWN);
        if (verdict !== ProbeVerdict.UNKNOWN) {
          kept.verdicts[voice.shortName] = {
            verdict,
            checkedAt: now()
          };
        }
      }
    });
    await writeJson({
      file,
      value: kept
    });
  }

  return {
    extra,
    refresh
  } satisfies VoiceDiscovery;
}
