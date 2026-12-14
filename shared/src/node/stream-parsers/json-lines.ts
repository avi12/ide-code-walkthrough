// Lenient reading of JSON other programs write: a member of the wrong type reads as absent, unknown ones are ignored.
import { z } from "zod";

import { nonBlank, optionalTextSchema } from "@/shared/src/text.ts";
import { jsonObjectSchema } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

export type { JsonObject };

export const optionalNumberSchema = z.number().optional().catch(undefined);
export const optionalBooleanSchema = z.boolean().optional().catch(undefined);
export const optionalJsonObjectSchema = jsonObjectSchema.optional().catch(undefined);
/** A string with something in it. */
export const optionalNonBlankSchema = z.string().transform(nonBlank).optional().catch(undefined);

/** An object of this shape, or undefined for what is not an object. */
export function lenientObject<Shape extends z.ZodRawShape>(shape: Shape) {
  return z.object(shape).optional().catch(undefined);
}

/** The entries of an array that fit `item`; no entry at all for what is not an array. */
export function lenientList<Item extends z.ZodType>(item: Item) {
  return z
    .array(z.unknown())
    .catch([])
    .transform(entries =>
      entries.flatMap(entry => {
        const parsed = item.safeParse(entry);
        return parsed.success ? [parsed.data] : [];
      })
    );
}

/** The members of an object that hold a string. */
export const stringRecordSchema = jsonObjectSchema.catch({}).transform(record =>
  Object.fromEntries(
    Object.entries(record).flatMap(([key, value]) => {
      const text = optionalTextSchema.parse(value);
      return text === undefined ? [] : [[key, text] as const];
    })
  )
);

/** Never throws: a line that is not a JSON object reads as undefined. */
export function objectOrUndefined(line: string) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) {
    return undefined;
  }

  try {
    return optionalJsonObjectSchema.parse(JSON.parse(trimmed));
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }

    throw error;
  }
}

export function stringOf({ json, name }: { json: JsonObject; name: string }) {
  return optionalTextSchema.parse(json[name]);
}

export function booleanOf({ json, name }: { json: JsonObject; name: string }) {
  return optionalBooleanSchema.parse(json[name]);
}

export function numberOf({ json, name }: { json: JsonObject; name: string }) {
  return optionalNumberSchema.parse(json[name]);
}

export function childOf({ json, name }: { json: JsonObject; name: string }) {
  return optionalJsonObjectSchema.parse(json[name]);
}

export function listOf({ json, name }: { json: JsonObject; name: string }) {
  return lenientList(jsonObjectSchema).parse(json[name]);
}
