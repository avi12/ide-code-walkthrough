import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/** Read and written by this user alone. */
export const OWNER_ONLY = 0o600;

/** Writes a file only this user can read: whole or not at all, so that no reader ever finds half of it. */
export async function writeOwnerFile({ file, text }: { file: string; text: string }) {
  const draft = `${file}.${randomUUID()}`;
  await mkdir(path.dirname(file), { recursive: true });
  try {
    await writeFile(draft, text, { mode: OWNER_ONLY });
    await rename(draft, file);
  } catch (error) {
    await rm(draft, { force: true });
    throw error;
  }
}
