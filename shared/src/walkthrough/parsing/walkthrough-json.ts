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
  const trimmed = value?.trim();
  return trimmed === "" ? undefined : trimmed;
}

function unfenceMermaid(source: string) {
  const inner = MERMAID_FENCE.exec(source)?.[2] ?? source;
  const trimmed = inner.trim();
  return trimmed === "" ? undefined : trimmed;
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

export const StepOutcomeKind = {
  KEPT: "kept",
  DROPPED: "dropped"
} as const;

type StepOutcome =
  | {
      readonly kind: typeof StepOutcomeKind.KEPT;
      readonly step: WalkthroughStep;
    }
  | {
      readonly kind: typeof StepOutcomeKind.DROPPED;
      readonly reason: string;
    };

function dropped(reason: string) {
  return {
    kind: StepOutcomeKind.DROPPED,
    reason
  } satisfies StepOutcome;
}

function toStep(json: WalkthroughBlockStep) {
  const file = projectPath(json.file);
  if (file === undefined) {
    return dropped(`/file: '${json.file}' is not a path inside the project`);
  }

  const lines = rangeOf(json);
  if (lines === undefined) {
    return dropped("/endLine: ends before the step starts");
  }

  const title = text(json.title);
  if (title === undefined) {
    return dropped("/title: is blank");
  }

  const explanation = text(json.explanation);
  if (explanation === undefined) {
    return dropped("/explanation: is blank");
  }

  const mermaid = text(json.mermaid);
  return {
    kind: StepOutcomeKind.KEPT,
    step: {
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
    }
  } satisfies StepOutcome;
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
    const outcome = parsed.success ? toStep(parsed.data) : undefined;
    return (outcome?.kind === StepOutcomeKind.KEPT ? [outcome.step] : []) satisfies WalkthroughStep[];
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
