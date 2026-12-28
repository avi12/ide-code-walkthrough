import { z } from "zod";

/** `text` as it is, or undefined when there is nothing but space in it. */
export function nonBlank(text: string | undefined) {
  const hasText = text !== undefined && text.trim() !== "";
  return hasText ? text : undefined;
}

const MAX_FIELD_CHARS = 1500;

/** The text trimmed and cut to `limit` characters, with an ellipsis when it was cut. */
export function capped({ text, limit = MAX_FIELD_CHARS }: { text: string; limit?: number }) {
  const trimmed = text.trim();
  return trimmed.length > limit ? `${trimmed.slice(0, limit)}...` : trimmed;
}

/** `text` with every character a regular expression reads specially escaped. */
export function escapeRegex(text: string) {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

/** What went wrong, in the error's own words. */
export function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** A string, or undefined for anything else. */
export const optionalTextSchema = z.string().optional().catch(undefined);

/** `value` when it is a string. */
export function textOf(value: unknown) {
  return optionalTextSchema.parse(value);
}
