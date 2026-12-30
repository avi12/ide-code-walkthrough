import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { z } from "zod";

import { SystemErrorCode, systemErrorCode } from "@/shared/src/system-error.ts";

const RETRY_MS = 200;
/** Longer than a lock is ever held, a sign-in somebody takes their time for included: an older one was left behind. */
const LONGEST_HOLD_MS = 15 * 60_000;
/** Windows says the last two of a file that is just being deleted. */
const TAKEN_CODES: ReadonlySet<unknown> = new Set([
  SystemErrorCode.EXISTS,
  SystemErrorCode.NOT_PERMITTED,
  SystemErrorCode.BUSY
]);

/** What is written in a lock: the process that holds it. Nothing is, for the moment between its making and its writing. */
const ownerSchema = z.coerce.number().pipe(z.int().positive());

function isRunning(processId: number) {
  try {
    // Sends nothing, and only tells whether there is such a process
    process.kill(processId, 0);
    return true;
  } catch (error) {
    return systemErrorCode(error) === SystemErrorCode.NOT_PERMITTED;
  }
}

/** Whether the process that took the lock ended without giving it back. */
async function isLeftBehind(file: string) {
  try {
    const [text, { mtimeMs }] = await Promise.all([readFile(file, "utf8"), stat(file)]);
    const owner = ownerSchema.safeParse(text).data;
    const isTooOld = Date.now() - mtimeMs > LONGEST_HOLD_MS;
    const isOwnerGone = owner !== undefined && !isRunning(owner);
    return isTooOld || isOwnerGone;
  } catch {
    // Given back meanwhile
    return false;
  }
}

async function isTaken(file: string) {
  try {
    await writeFile(file, String(process.pid), { flag: "wx" });
    return false;
  } catch (error) {
    if (TAKEN_CODES.has(systemErrorCode(error))) {
      return true;
    }

    throw error;
  }
}

/** Runs `run` while no other process of this user holds the lock `file`, waiting for it until `signal` aborts. */
export async function withFileLock<Result>({
  file,
  run,
  signal
}: {
  file: string;
  run: () => Promise<Result>;
  signal?: AbortSignal | undefined;
}) {
  const patience = AbortSignal.timeout(LONGEST_HOLD_MS);
  const waiting = signal === undefined ? patience : AbortSignal.any([signal, patience]);
  await mkdir(path.dirname(file), { recursive: true });
  while (await isTaken(file)) {
    if (await isLeftBehind(file)) {
      await rm(file, { force: true });
    } else {
      await sleep(RETRY_MS, undefined, { signal: waiting });
    }
  }

  try {
    return await run();
  } finally {
    await rm(file, { force: true });
  }
}
