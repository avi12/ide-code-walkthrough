import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { IS_WINDOWS } from "@/shared/src/host/os-audio/system/platform.ts";

const COPY_FOLDER = path.join(tmpdir(), "ide-code-walkthrough");
const HASH_LENGTH = 16;
const EXECUTABLE_MODE = 0o755;

/**
 * A copy of a shipped native file, named by its contents, which is what a host loads or runs: Windows locks a loaded
 * library and a running executable, and a rebuild must replace the shipped one while a host still uses the old.
 */
export function nativeCopy(file: string) {
  const hash = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, HASH_LENGTH);
  const { name, ext } = path.parse(file);
  const copy = path.join(COPY_FOLDER, `${name}-${hash}${ext}`);
  if (!existsSync(copy)) {
    mkdirSync(COPY_FOLDER, { recursive: true });
    copyFileSync(file, copy);

    if (!IS_WINDOWS) {
      chmodSync(copy, EXECUTABLE_MODE);
    }
  }

  return copy;
}
