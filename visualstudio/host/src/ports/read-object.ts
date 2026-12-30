import { readFileSync } from "node:fs";

import { asObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

/** The JSON object in the file at `path`; undefined when it is missing or holds anything else. */
export function readObject(path: string) {
  try {
    return asObject(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return undefined;
  }
}
