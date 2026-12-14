import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

/** A payload the host built itself and the page trusts without re-validating: only its envelope was checked. */
export function trusted<Payload>(payload: JsonObject) {
  return payload as JsonObject & Payload;
}
