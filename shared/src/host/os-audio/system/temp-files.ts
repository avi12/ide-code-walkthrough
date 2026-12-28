import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Where a WAV file is written for a tool to read. */
export interface TempFiles {
  write(bytes: Uint8Array): Promise<string>;
  remove(path: string): Promise<void>;
}

/** Files in one folder of the system's temp directory, made on first use. */
export function nodeTempFiles() {
  let folder: Promise<string> | undefined;
  let count = 0;
  return {
    async write(bytes) {
      folder ??= mkdtemp(join(tmpdir(), "code-walkthrough-"));
      count += 1;
      const path = join(await folder, `${count}.wav`);
      await writeFile(path, bytes);
      return path;
    },
    async remove(path) {
      await rm(path, { force: true });
    }
  } satisfies TempFiles;
}
