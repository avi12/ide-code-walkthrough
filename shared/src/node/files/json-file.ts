import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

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
