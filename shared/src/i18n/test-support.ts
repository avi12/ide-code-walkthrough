import { readdirSync } from "node:fs";
import path from "node:path";

const SKIPPED_FOLDERS: ReadonlySet<string> = new Set([
  "node_modules",
  ".svelte-check",
  ".intellij-svelte",
  "dist",
  "out",
  "harness",
  "_locales"
]);

/** The files under `directory` whose name matches `extension`, without walking into dependency or build folders. */
export function filesUnder({ directory, extension }: { directory: string; extension: RegExp }) {
  const found: string[] = [];
  const pending = [directory];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const entries = readdirSync(next, { withFileTypes: true }).filter(entry => !SKIPPED_FOLDERS.has(entry.name));
    pending.push(...entries.filter(entry => entry.isDirectory()).map(entry => path.join(next, entry.name)));
    found.push(
      ...entries.filter(entry => entry.isFile() && extension.test(entry.name)).map(entry => path.join(next, entry.name))
    );
  }
  return found;
}
