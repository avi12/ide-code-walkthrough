// Model and agent logos from models.dev and the ACP registry. Asking never waits: what is kept is answered at once,
// the rest is downloaded behind, and the listeners hear when there is more to show.
import path from "node:path";

import { readPublicRegistry } from "@/shared/src/node/acp/registry/public-registry.ts";
import { readJson, writeJson } from "@/shared/src/node/files/json-file.ts";
import { DAY_MS } from "@/shared/src/time.ts";

import { createLogoStore, RETRY_MS } from "./logo-store.ts";
import { createLogoMatcher } from "./matching.ts";
import type { LogoMatcher } from "./matching.ts";
import { brandLogoUrls, CATALOG_URLS, fetchText, isLogoCatalog, parseCatalogs, SIZE_LIMITS } from "./sources.ts";
import type { LogoCatalog } from "./sources.ts";

const FILES = {
  CATALOG: "catalog.json",
  LOGOS: "logos.json",
  REGISTRY: "acp-registry.json"
} as const;
/**
 * The ACP registry copy the logos keep in `folder`, which a list of the registry's agents reads too.
 *
 * @param folder - The logos' folder.
 * @returns The file's path.
 * @example
 *   const agents = await readPublicRegistry({ cacheFile: registryCacheFile(folder) });
 *   agents.length;
 */
export function registryCacheFile(folder: string) {
  return path.join(folder, FILES.REGISTRY);
}

/** Logos arrive one by one; the views are built once for those that arrive together. */
const SETTLE_MS = 150;

interface LogoQuery {
  /** The model's id and name; none for the agent itself. */
  readonly model: readonly string[];
  /** The names the agent goes by. */
  readonly agent: readonly string[];
}

export interface Logo {
  /** The same for every model that shows this logo, so a view carries it once. */
  readonly id: string;
  readonly dataUrl: string;
}

async function downloadCatalog() {
  const [models, providers] = await Promise.all([
    fetchText({
      url: CATALOG_URLS.MODELS,
      limit: SIZE_LIMITS.models
    }),
    fetchText({
      url: CATALOG_URLS.PROVIDERS,
      limit: SIZE_LIMITS.providers
    })
  ]);
  const catalog = parseCatalogs({
    models,
    providers
  });
  if (catalog.models.length === 0) {
    throw new Error(`${CATALOG_URLS.MODELS} lists no model`);
  }

  return catalog;
}

/** The models' and agents' logos, from the public catalogs kept in `folder`; `onChange` hears when more arrived. */
export function createRemoteLogos({ folder, onChange }: { folder: string; onChange: () => void }) {
  let matcher: LogoMatcher | undefined;
  let catalog: LogoCatalog | undefined;
  let loading: Promise<void> | undefined;
  let nextLoadAt = 0;
  let announcement: ReturnType<typeof setTimeout> | undefined;
  let isDisposed = false;

  function announce() {
    if (isDisposed || announcement !== undefined) {
      return;
    }

    announcement = setTimeout(() => {
      announcement = undefined;
      onChange();
    }, SETTLE_MS);
  }

  const store = createLogoStore({
    file: path.join(folder, FILES.LOGOS),
    onArrival: announce
  });

  async function use(read: LogoCatalog) {
    // Without the registry the agents still have their providers' logos
    const agents = await readPublicRegistry({ cacheFile: registryCacheFile(folder) }).catch(() => []);
    catalog = read;
    matcher = createLogoMatcher({
      catalog: read,
      agents
    });
    announce();
  }

  async function read() {
    // Moved on again once the reading says how old the catalog is
    nextLoadAt = Date.now() + RETRY_MS;
    const file = path.join(folder, FILES.CATALOG);
    if (catalog === undefined) {
      const [kept] = await Promise.all([readJson(file), store.load()]);
      if (isLogoCatalog(kept)) {
        await use(kept);
      }
    }

    const isFresh = catalog !== undefined && Date.now() - catalog.fetchedAt < DAY_MS;
    if (!isFresh) {
      try {
        const downloaded = await downloadCatalog();
        await use(downloaded);
        await writeJson({
          file,
          value: downloaded
        });
      } catch (error) {
        console.warn("The model catalog was not downloaded", error);
        return;
      }
    }

    nextLoadAt = (catalog?.fetchedAt ?? 0) + DAY_MS;
  }

  /** Reads the catalogs, one reading at a time. */
  function load() {
    loading ??= read().finally(() => {
      loading = undefined;
    });
    return loading;
  }

  function firstKept(urls: readonly string[]) {
    for (const url of urls) {
      const dataUrl = store.get(url);
      if (dataUrl) {
        return {
          id: url,
          dataUrl
        } satisfies Logo;
      }
    }

    return undefined;
  }

  return {
    /** The model's maker's logo, else the agent's; undefined while neither is here. */
    logoOf({ model, agent }: LogoQuery) {
      if (Date.now() >= nextLoadAt) {
        void load();
      }

      if (matcher === undefined) {
        return undefined;
      }

      const matched = [...(model.length > 0 ? matcher.modelLogos(model) : []), matcher.agentLogo(agent)].filter(
        found => found !== undefined
      );
      const found = firstKept(matched);
      if (found !== undefined) {
        return found;
      }

      // Only once the catalogs are known to have nothing: until then theirs may still arrive
      const isPending = matched.some(url => store.get(url) === undefined);
      return isPending ? undefined : firstKept(brandLogoUrls(agent));
    },
    load,
    dispose() {
      isDisposed = true;
      clearTimeout(announcement);
    }
  };
}

/** The remote logos made by `createRemoteLogos`. */
export type RemoteLogos = ReturnType<typeof createRemoteLogos>;
