// Validates the walkthrough JSON into the strong model types; a step that does not validate is dropped.
import type { LineRange, Walkthrough, WalkthroughStep } from "@/shared/src/model.ts";
import {
  walkthroughBlockStepSchema,
  walkthroughEnvelopeSchema
} from "@/shared/src/walkthrough/contracts/agent-blocks.ts";
import type { FocusRange, WalkthroughBlockStep } from "@/shared/src/walkthrough/contracts/agent-blocks.ts";
import { lineRange, projectPath } from "@/shared/src/walkthrough/model/brands.ts";
import { areaName, inferredAreaName } from "@/shared/src/walkthrough/tracking/area.ts";

import type { JsonObject } from "./fenced-blocks.ts";

const MERMAID_FENCE = /^\s*(```|~~~)\s*mermaid\s*\n(.*?)\n?\s*(```|~~~)\s*$/s;
const DEFAULT_TITLE = "Walkthrough";

function text(value: string | undefined) {
  return value?.trim() || undefined;
}

function unfenceMermaid(source: string) {
  return text(MERMAID_FENCE.exec(source)?.[2] ?? source);
}

/** Undefined when the range ends before it starts; a missing `endLine` is the start line. */
function rangeOf({ startLine, endLine }: FocusRange) {
  return lineRange({
    start: startLine,
    end: endLine ?? startLine
  });
}

/** The `focus` ranges that lie inside the step's own `lines`; one outside it (or ending before it starts) is dropped. */
function focusRanges({ focus, lines }: { focus: readonly FocusRange[]; lines: LineRange }) {
  return focus
    .map(rangeOf)
    .filter((range): range is LineRange => range !== undefined && range.start >= lines.start && range.end <= lines.end);
}

/** Undefined for a path outside the project, lines that end before they start, or a blank title or explanation. */
function toStep(json: WalkthroughBlockStep) {
  const file = projectPath(json.file);
  const lines = rangeOf(json);
  const title = text(json.title);
  const explanation = text(json.explanation);
  const isUsable = file !== undefined && lines !== undefined && title !== undefined && explanation !== undefined;
  if (!isUsable) {
    return undefined;
  }

  const mermaid = text(json.mermaid);
  return {
    file,
    lines,
    title,
    explanation,
    mermaid: mermaid === undefined ? undefined : unfenceMermaid(mermaid),
    narration: text(json.narration) ?? title,
    area: areaName(text(json.area)) ?? inferredAreaName(file),
    focus: focusRanges({
      focus: json.focus ?? [],
      lines
    })
  } satisfies WalkthroughStep;
}

/**
 * Undefined when the block does not match the schema as a whole or no step survives. A step that breaks the schema, or
 * the rules the schema cannot say (a path out of the project, an end line before the start), is dropped.
 * A missing title reads as "Walkthrough", a missing narration as the step title.
 */
export function toWalkthrough(json: JsonObject) {
  const block = walkthroughEnvelopeSchema.safeParse(json).data;
  if (block === undefined) {
    return undefined;
  }

  const steps = block.steps.flatMap(item => {
    const parsed = walkthroughBlockStepSchema.safeParse(item);
    return (parsed.success && toStep(parsed.data)) || [];
  });
  if (steps.length === 0) {
    return undefined;
  }

  return {
    title: text(block.title) ?? DEFAULT_TITLE,
    summary: text(block.summary) ?? "",
    steps
  } satisfies Walkthrough | undefined;
}
