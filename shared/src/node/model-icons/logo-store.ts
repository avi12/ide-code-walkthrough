// The logos kept on disk: served as they are, fetched again after a day, and kept when that fails.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { createGuard } from "@/shared/src/guard.ts";

import { fetchText, GENERIC_LOGO_URL, NotFoundError, SIZE_LIMITS, svgDataUrl } from "./sources.ts";

export const DAY_MS = 86_400_000;
/** How long a download that failed is left alone. */
export const RETRY_MS = 600_000;

const keptLogo = z.object({
  fetchedAt: z.number(),
  /** Null where the source has no logo of its own. */
  dataUrl: z.string().startsWith("data:image/svg+xml;base64,").nullable()
});
const isKeptLogos = createGuard(z.record(z.string(), keptLogo));

export async function readJson(file: string) {
  try {
    const value: unknown = JSON.parse(await readFile(file, "utf8"));
    return value;
  } catch {
    // Not written yet, or cut short: it is downloaded again
    return undefined;
  }
}

export async function writeJson({ file, value }: { file: string; value: unknown }) {
  try {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(value));
  } catch (error) {
    console.warn(`${file} was not written`, error);
  }
}

/** The logos downloaded so far, kept in `file` between sessions; `onArrival` hears each one that changed. */
export function createLogoStore({ file, onArrival }: { file: string; onArrival: () => void }) {
  const kept = new Map<string, z.infer<typeof keptLogo>>();
  const pending = new Set<string>();
  const failedAt = new Map<string, number>();
  let generic: Promise<string> | undefined;

  function keep({ url, dataUrl }: { url: string; dataUrl: string | null }) {
    const isNews = kept.get(url)?.dataUrl !== dataUrl;
    kept.set(url, {
      fetchedAt: Date.now(),
      dataUrl
    });
    failedAt.delete(url);

    if (isNews) {
      onArrival();
    }
  }

  function genericLogo() {
    generic ??= fetchText({
      url: GENERIC_LOGO_URL,
      limit: SIZE_LIMITS.logo
    }).catch((error: unknown) => {
      generic = undefined;
      throw error;
    });
    return generic;
  }

  async function download(url: string) {
    pending.add(url);
    try {
      const [svg, genericSvg] = await Promise.all([
        fetchText({
          url,
          limit: SIZE_LIMITS.logo
        }),
        genericLogo()
      ]);
      keep({
        url,
        dataUrl: svg === genericSvg ? null : (svgDataUrl(svg) ?? null)
      });
    } catch (error) {
      if (error instanceof NotFoundError) {
        keep({
          url,
          dataUrl: null
        });
      } else {
        // Offline: whatever is kept goes on being shown
        failedAt.set(url, Date.now());
      }
    } finally {
      pending.delete(url);

      if (pending.size === 0) {
        await writeJson({
          file,
          value: Object.fromEntries(kept)
        });
      }
    }
  }

  return {
    async load() {
      const read = await readJson(file);
      if (isKeptLogos(read)) {
        for (const [url, logo] of Object.entries(read)) {
          kept.set(url, logo);
        }
      }
    },
    /** The logo as it is kept now: a data URL, null where there is none, undefined while it is not known. */
    get(url: string) {
      const logo = kept.get(url);
      const isDue = logo === undefined || Date.now() - logo.fetchedAt > DAY_MS;
      const isResting = Date.now() - (failedAt.get(url) ?? 0) < RETRY_MS;
      const isWanted = isDue && !isResting && !pending.has(url);
      if (isWanted) {
        void download(url);
      }

      return logo?.dataUrl;
    }
  };
}

/** A logo store made by `createLogoStore`. */
export type LogoStore = ReturnType<typeof createLogoStore>;
