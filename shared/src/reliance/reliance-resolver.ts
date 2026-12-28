import { UNKNOWN_HASH } from "@/shared/src/index.ts";
import type { ContentHash, Reliance, WalkthroughStep } from "@/shared/src/index.ts";

import type { Locator } from "./locator.ts";
import type { AbsolutePath, FileHasher, ReferenceFinder } from "./reliance-ports.ts";

export const MAX_DEPTH = 3;
export const MAX_FILES = 80;

export interface ResolverDeps {
  readonly references: ReferenceFinder;
  readonly hasher: FileHasher;
  readonly locator: Locator;
}

async function referencedBy({ references, file }: { references: ReferenceFinder; file: AbsolutePath }) {
  try {
    return await references.referencedFiles(file);
  } catch {
    return [];
  }
}

/** The file's hash as the agent read it, when it was asked at `askedAt`. The time is read last, so no write slips by. */
async function hashAsRead({ hasher, file, askedAt }: { hasher: FileHasher; file: AbsolutePath; askedAt: number }) {
  try {
    const hash = await hasher.hash(file);
    const modifiedAt = await hasher.modifiedAt(file);
    const isChangedSince = hash !== undefined && modifiedAt !== undefined && modifiedAt > askedAt;
    return isChangedSince ? UNKNOWN_HASH : hash;
  } catch {
    return undefined;
  }
}

/** Level by level, each level in sorted order, so the same project always gives the same list. */
async function closure({
  start,
  referencesOf
}: {
  start: AbsolutePath;
  referencesOf: (file: AbsolutePath) => Promise<readonly AbsolutePath[]>;
}) {
  const seen = new Set<AbsolutePath>([start]);
  const ordered: AbsolutePath[] = [start];
  let frontier: readonly AbsolutePath[] = [start];
  for (let depth = 0; depth < MAX_DEPTH && frontier.length > 0 && ordered.length < MAX_FILES; depth += 1) {
    const found = new Set<AbsolutePath>();
    const referenceLists = await Promise.all(frontier.map(referencesOf));
    for (const file of referenceLists.flat()) {
      if (!seen.has(file)) {
        found.add(file);
      }
    }
    const next = [...found].toSorted().slice(0, MAX_FILES - ordered.length);
    for (const file of next) {
      seen.add(file);
      ordered.push(file);
    }
    frontier = next;
  }
  return ordered;
}

/** The files each step relies on: its own file and what the language server says it references, to depth 3. */
export function createRelianceResolver(deps: ResolverDeps) {
  /**
   * The steps with `reliesOn` filled in, for an answer the agent was asked for at `askedAt`. Each file is resolved and
   * hashed once for the whole call.
   */
  async function resolve({ steps, askedAt }: { steps: readonly WalkthroughStep[]; askedAt: number }) {
    const referenceCache = new Map<AbsolutePath, Promise<readonly AbsolutePath[]>>();
    const hashCache = new Map<AbsolutePath, Promise<ContentHash | undefined>>();
    function referencesOf(file: AbsolutePath) {
      const cached =
        referenceCache.get(file) ??
        referencedBy({
          references: deps.references,
          file
        });
      referenceCache.set(file, cached);
      return cached;
    }
    function hashOf(file: AbsolutePath) {
      const cached =
        hashCache.get(file) ??
        hashAsRead({
          hasher: deps.hasher,
          file,
          askedAt
        });
      hashCache.set(file, cached);
      return cached;
    }

    const resolved: WalkthroughStep[] = [];
    for (const step of steps) {
      const files = await closure({
        start: deps.locator.absolute(step.file),
        referencesOf
      });
      const hashes = await Promise.all(files.map(hashOf));
      const reliesOn: Reliance[] = [];
      for (const [index, file] of files.entries()) {
        const hash = hashes[index];
        if (hash !== undefined) {
          reliesOn.push({
            path: deps.locator.relied(file),
            hash
          });
        }
      }
      resolved.push({
        ...step,
        reliesOn
      });
    }
    return resolved;
  }

  return { resolve };
}
