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
