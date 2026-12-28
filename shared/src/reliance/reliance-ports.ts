import { brand } from "@/shared/src/brand.ts";
import type { Brand, ContentHash } from "@/shared/src/index.ts";

/** An absolute file path with forward slashes. */
export type AbsolutePath = Brand<string, "AbsolutePath">;

/** The editor's language intelligence: which files a file refers to. Empty when it has nothing to say. */
export interface ReferenceFinder {
  referencedFiles(file: AbsolutePath): Promise<readonly AbsolutePath[]>;
}

/** The largest file a `FileHasher` tracks, in bytes; a larger one hashes to `undefined`. */
export const MAX_HASHED_FILE_BYTES = 1_048_576;

/** Hashes file bytes; `undefined` for a file that is missing, unreadable or too large to track. */
export interface FileHasher {
  hash(file: AbsolutePath): Promise<ContentHash | undefined>;
  /** When the file was last written, in milliseconds since the epoch; `undefined` for a missing one. */
  modifiedAt(file: AbsolutePath): Promise<number | undefined>;
}

/** Tells when any of `files` may have changed (a watcher event or a save). */
export interface FileChanges {
  watch({ files, onChange }: { files: readonly AbsolutePath[]; onChange: (file: AbsolutePath) => void }): {
    dispose(): void;
  };
}

/** An absolute path the way the reliance logic spells it: forward slashes. */
export function absolutePath(path: string) {
  return brand<AbsolutePath>(path.replaceAll("\\", "/"));
}
