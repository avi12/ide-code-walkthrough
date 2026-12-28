import { readFileSync } from "node:fs";

import { asObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

/** `values` with `key` set to `value`, or without `key` when `value` is undefined. */
export function withEntry({ values, key, value }: { values: JsonObject; key: string; value: unknown }) {
  const others = Object.fromEntries(Object.entries(values).filter(([name]) => name !== key));
  return value === undefined
    ? others
    : {
        ...others,
        [key]: value
      };
}

/** The JSON object in the file at `path`; undefined when it is missing or holds anything else. */
export function readObject(path: string) {
  try {
    return asObject(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return undefined;
  }
}
