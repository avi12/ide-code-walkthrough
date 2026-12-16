// The public catalogs the model and agent logos come from, read as untrusted data. Requests carry nothing of the user's.
import { z } from "zod";

import { createGuard } from "@/shared/src/guard.ts";
import { readChunks } from "@/shared/src/node/web-stream.ts";

const MODELS_DEV = "https://models.dev";

export const CATALOG_URLS = {
  MODELS: `${MODELS_DEV}/models.json`,
  PROVIDERS: `${MODELS_DEV}/api.json`
} as const;

/** An id no catalog has: models.dev answers it with its generic logo, which is how "no logo" is told apart. */
export const GENERIC_LOGO_URL = `${MODELS_DEV}/logos/labs/no-such-lab.svg`;

export function labLogoUrl(lab: string) {
  return `${MODELS_DEV}/logos/labs/${encodeURIComponent(lab)}.svg`;
}

export function providerLogoUrl(provider: string) {
  return `${MODELS_DEV}/logos/${encodeURIComponent(provider)}.svg`;
}

/** LobeHub's brand logos, for the agents and the makers the catalogs have none of (Microsoft Copilot, IBM). */
const BRAND_LOGOS = "https://unpkg.com/@lobehub/icons-static-svg@latest/icons";

/** Where a brand's logo would be: under the whole name, else under it without its maker's (`Microsoft Copilot`). */
export function brandLogoUrls(names: readonly string[]) {
  const slugs = names.flatMap(name => {
    const words = name.toLowerCase().match(/[a-z0-9]+/g) ?? [];
    return [words.join(""), words.slice(1).join("")];
  });
  return [...new Set(slugs)].filter(slug => slug.length > 0).map(brandLogoUrl);
}

export function brandLogoUrl(slug: string) {
  return `${BRAND_LOGOS}/${slug}.svg`;
}

const MEBIBYTE = 1_048_576;

export const SIZE_LIMITS = {
  models: 8 * MEBIBYTE,
  providers: 32 * MEBIBYTE,
  logo: MEBIBYTE / 16
} as const;

const FETCH_TIMEOUT_MS = 30_000;
const NOT_FOUND = 404;

/** The source says it has nothing at that address, unlike a download that failed and may work later. */
export class NotFoundError extends Error {}

export async function fetchText({ url, limit }: { url: string; limit: number }) {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (response.status === NOT_FOUND) {
    throw new NotFoundError(`${url} is not there`);
  }

  const isRefused = !response.ok || Number(response.headers.get("content-length") ?? 0) > limit;
  if (isRefused || response.body === null) {
    throw new Error(`${url} answered ${response.status}, or more than ${limit} bytes`);
  }

  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of readChunks(response.body)) {
    size += chunk.byteLength;

    if (size > limit) {
      throw new Error(`${url} is over ${limit} bytes`);
    }

    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString("utf8");
}

const catalogModel = z.object({
  name: z.string(),
  family: z.string().optional()
});
const catalogProvider = z.object({ name: z.string() });
const isCatalogModel = createGuard(catalogModel);
const isCatalogProvider = createGuard(catalogProvider);
const isTable = createGuard(z.record(z.string(), z.unknown()));
/** Safe in a URL's path, which is where a lab's or a provider's id goes. */
const CATALOG_ID = /^[a-z0-9][a-z0-9._-]*$/i;

const logoCatalog = z.object({
  fetchedAt: z.number(),
  models: z.array(
    z.object({
      lab: z.string().regex(CATALOG_ID),
      id: z.string(),
      name: z.string(),
      family: z.string().optional()
    })
  ),
  providers: z.array(
    z.object({
      id: z.string().regex(CATALOG_ID),
      name: z.string()
    })
  )
});

/** What is kept of the two catalogs: a few percent of their size. */
export type LogoCatalog = z.infer<typeof logoCatalog>;
export const isLogoCatalog = createGuard(logoCatalog);

function tableOf(text: string) {
  const root: unknown = JSON.parse(text);
  return isTable(root) ? Object.entries(root) : [];
}

/** `models.json` is keyed `lab/model-id`; `api.json` by provider. An entry that does not fit is left out. */
export function parseCatalogs({ models, providers }: { models: string; providers: string }) {
  return {
    fetchedAt: Date.now(),
    models: tableOf(models).flatMap(([key, entry]) => {
      const [lab = "", ...rest] = key.split("/");
      const isUsable = CATALOG_ID.test(lab) && rest.length > 0 && isCatalogModel(entry);
      return isUsable
        ? [
            {
              lab,
              id: rest.join("/"),
              name: entry.name,
              ...(entry.family === undefined ? {} : { family: entry.family })
            }
          ]
        : [];
    }),
    providers: tableOf(providers).flatMap(([id, entry]) => {
      const isUsable = CATALOG_ID.test(id) && isCatalogProvider(entry);
      return isUsable
        ? [
            {
              id,
              name: entry.name
            }
          ]
        : [];
    })
  } satisfies LogoCatalog;
}

/** An SVG as an image's address; undefined for what is not one. As an image it can run and load nothing. */
export function svgDataUrl(svg: string) {
  const isSvg = /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(svg);
  return isSvg ? `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` : undefined;
}
