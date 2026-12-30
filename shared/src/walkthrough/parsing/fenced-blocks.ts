import { z } from "zod";

import { firstJsonText, jsonCharacters, parseJson } from "@/shared/src/agent/tools/json.ts";
import { createGuard } from "@/shared/src/guard.ts";

/** A fenced block: `firstLine` is the opening fence, `endLine` is exclusive and past the closing fence. */
export interface FencedBlock {
  readonly tag: string;
  readonly firstLine: number;
  readonly endLine: number;
  readonly content: string;
}

/** Any object that is not an array, checked in place. */
export const jsonObjectSchema = z.custom<Readonly<Record<string, unknown>>>(
  value => typeof value === "object" && value !== null && !Array.isArray(value)
);
export type JsonObject = z.infer<typeof jsonObjectSchema>;

export const OPENING_FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w-]*)[^`]*$/;

export function splitLines(text: string) {
  return text.replaceAll("\r\n", "\n").split(/\r\n|\n|\r/);
}

function closingLine({ lines, from, fence }: { lines: readonly string[]; from: number; fence: string }) {
  const marker = fence.charAt(0);
  const closing = new RegExp(`^\\s{0,3}${marker}{${fence.length},}\\s*$`);
  const found = lines.findIndex((line, index) => index >= from && closing.test(line));
  return found === -1 ? undefined : found;
}

/** The fenced code blocks of a markdown answer, for reading the machine-readable blocks an agent was asked for. */
export function findFencedBlocks(lines: readonly string[]) {
  const blocks: FencedBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const opening = OPENING_FENCE.exec(lines[index] ?? "");
    const fence = opening?.[1];
    if (opening === null || fence === undefined) {
      index++;
      continue;
    }

    const closing = closingLine({
      lines,
      from: index + 1,
      fence
    });
    const content = lines.slice(index + 1, closing ?? lines.length).join("\n");
    const endLine = closing === undefined ? lines.length : closing + 1;
    blocks.push({
      tag: opening[2] ?? "",
      firstLine: index,
      endLine,
      content
    });
    index = endLine;
  }
  return blocks;
}

export const isRecord = createGuard(jsonObjectSchema);

/** `value` when it is a JSON object. */
export function asObject(value: unknown) {
  return isRecord(value) ? value : undefined;
}

const CONTROL_ESCAPES: Readonly<Record<string, string>> = {
  "\n": "\\n",
  "\r": "\\r",
  "\t": "\\t"
};

/** Raw line breaks and tabs inside strings, which an agent often writes, escaped so strict JSON accepts them. */
function escapeControlsInStrings(json: string) {
  let escaped = "";
  for (const { char, isInString } of jsonCharacters(json)) {
    escaped += (isInString ? CONTROL_ESCAPES[char] : undefined) ?? char;
  }
  return escaped;
}

/** Lenient JSON: skips text before the first `{`, ignores anything after the first object, takes raw line breaks in strings. */
export function firstJsonObject(content: string) {
  const text = firstJsonText({
    content,
    openers: ["{"]
  });
  return asObject(parseJson(escapeControlsInStrings(text ?? "")));
}
