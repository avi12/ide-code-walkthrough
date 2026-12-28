// Checks a value against the zod schema of its wire shape (`contracts/`), wording what does not fit as one log line.
import type { z } from "zod";

import { fail, ok } from "@/shared/src/brand.ts";
import type { Result } from "@/shared/src/brand.ts";
import { errorText } from "@/shared/src/text.ts";

const SUMMARY_LIMIT = 5;

/** The JSON Pointer to an offending value; the root's is empty. */
function pointerOf(path: readonly PropertyKey[]) {
  return path.map(key => `/${String(key).replaceAll("~", "~0").replaceAll("/", "~1")}`).join("");
}

/** `/steps/2/file: Invalid input`, the first few of them as one line. */
function violationSummary(issues: readonly z.core.$ZodIssue[]) {
  const shown = issues
    .slice(0, SUMMARY_LIMIT)
    .map(({ path, message }) => `${pointerOf(path) || "(root)"}: ${message}`)
    .join("; ");
  const more = issues.length - SUMMARY_LIMIT;
  return more > 0 ? `${shown}; and ${more} more` : shown;
}

/** `value` as `schema` reads it, or why it does not fit. */
export function checkValue<Schema extends z.ZodType>({ schema, value }: { schema: Schema; value: unknown }) {
  const result = schema.safeParse(value);
  return (result.success ? ok(result.data) : fail(violationSummary(result.error.issues))) satisfies Result<
    z.infer<Schema>
  >;
}

/** The same for JSON text. */
export function checkJson<Schema extends z.ZodType>({ schema, json }: { schema: Schema; json: string }) {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (error) {
    return fail(`(root): not JSON: ${errorText(error)}`);
  }
  return checkValue({
    schema,
    value
  });
}
