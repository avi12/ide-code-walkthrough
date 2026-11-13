import type { JsonObject } from "@/shared/src/walkthrough/fenced-blocks.ts";
import { isRecord } from "@/shared/src/walkthrough/fenced-blocks.ts";

export type { JsonObject };

/** Never throws: a line that is not a JSON object reads as undefined. */
export const objectOrUndefined = (line: string): JsonObject | undefined => {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return isRecord(parsed) ? parsed : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
};

export const stringOf = (json: JsonObject, name: string): string | undefined => {
  const value = json[name];
  return typeof value === "string" ? value : undefined;
};

export const booleanOf = (json: JsonObject, name: string): boolean | undefined => {
  const value = json[name];
  return typeof value === "boolean" ? value : undefined;
};

export const numberOf = (json: JsonObject, name: string): number | undefined => {
  const value = json[name];
  return typeof value === "number" ? value : undefined;
};

export const childOf = (json: JsonObject, name: string): JsonObject | undefined => {
  const value = json[name];
  return isRecord(value) ? value : undefined;
};

export const listOf = (json: JsonObject, name: string): readonly JsonObject[] => {
  const value = json[name];
  return Array.isArray(value) ? value.filter(isRecord) : [];
};
