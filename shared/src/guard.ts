import { z } from "zod";

/** A type guard out of a zod schema. */
export function createGuard<Schema extends z.ZodType>(schema: Schema) {
  return (value: unknown): value is z.infer<Schema> => schema.safeParse(value).success;
}

/** An object key that must be there in the type, though it may hold `undefined` (and be left out of the data). */
export function undefinable<Schema extends z.ZodType>(schema: Schema) {
  return schema.optional().transform(value => value);
}

/**
 * An object key typed `key?: Value` that also accepts an explicit `undefined`. The value is checked and kept as it is,
 * so this suits guards and checks, not schemas whose parsed output matters.
 */
export function omittable<Schema extends z.ZodType>(schema: Schema) {
  return z.exactOptional(z.custom<z.output<Schema>>(value => value === undefined || schema.safeParse(value).success));
}
