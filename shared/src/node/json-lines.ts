import type { JsonObject } from "@/shared/src/walkthrough/fenced-blocks.ts";
import { isRecord } from "@/shared/src/walkthrough/fenced-blocks.ts";

export type { JsonObject };

/** Never throws: a line that is not a JSON object reads as undefined. */
export function objectOrUndefined(line: string) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) {
    return undefined;
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    return (isRecord(parsed) ? parsed : undefined) satisfies JsonObject | undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }

    throw error;
  }
}

export function stringOf({ json, name }: { json: JsonObject; name: string }) {
  const value = json[name];
  return typeof value === "string" ? value : undefined;
}

export function booleanOf({ json, name }: { json: JsonObject; name: string }) {
  const value = json[name];
  return (typeof value === "boolean" ? value : undefined) satisfies boolean | undefined;
}

export function numberOf({ json, name }: { json: JsonObject; name: string }) {
  const value = json[name];
  return typeof value === "number" ? value : undefined;
}

export function childOf({ json, name }: { json: JsonObject; name: string }) {
  const value = json[name];
  return (isRecord(value) ? value : undefined) satisfies JsonObject | undefined;
}

export function listOf({ json, name }: { json: JsonObject; name: string }) {
  const value = json[name];
  return (Array.isArray(value) ? value.filter(isRecord) : []) satisfies readonly JsonObject[];
}
