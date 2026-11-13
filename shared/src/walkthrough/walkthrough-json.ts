// Validates the walkthrough JSON into the strong model types; a step that does not validate is dropped.
import type { LineRange, Walkthrough, WalkthroughStep } from "@/shared/src/model.ts";

import { areaName, inferredAreaName } from "./area.ts";
import { lineRange, projectPath } from "./brands.ts";
import { isRecord } from "./fenced-blocks.ts";
import type { JsonObject } from "./fenced-blocks.ts";
import { reasonsFor, validate, violationIndexUnder } from "./schemas.ts";

const MERMAID_FENCE = /^\s*(```|~~~)\s*mermaid\s*\n(.*?)\n?\s*(```|~~~)\s*$/s;
const DEFAULT_TITLE = "Walkthrough";
const STEPS_POINTER = "/steps";

function text({ json, name }: { json: JsonObject; name: string }) {
  const value = json[name];
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
}

function unfenceMermaid(source: string) {
  const inner = MERMAID_FENCE.exec(source)?.[2] ?? source;
  const trimmed = inner.trim();
  return trimmed === "" ? undefined : trimmed;
}

/** Undefined when the range ends before it starts; a missing `endLine` is the start line. */
function rangeOf(json: JsonObject) {
  const start = json["startLine"];
  const end = json["endLine"] ?? start;
  return (
    typeof start === "number" && typeof end === "number"
      ? lineRange({
          start,
          end
        })
      : undefined
  ) satisfies LineRange | undefined;
}

/** The `focus` ranges that lie inside the step's own `lines`; one outside it (or ending before it starts) is dropped. */
function focusRanges({ json, lines }: { json: JsonObject; lines: LineRange }) {
  const focus = json["focus"];
  const items: readonly unknown[] = Array.isArray(focus) ? focus : [];
  return items
    .filter(isRecord)
    .map(rangeOf)
    .filter((range): range is LineRange => range !== undefined && range.start >= lines.start && range.end <= lines.end);
}

type StepOutcome =
  | {
      readonly kind: "kept";
      readonly step: WalkthroughStep;
    }
  | {
      readonly kind: "dropped";
      readonly reason: string;
    };

function dropped(reason: string) {
  return {
    kind: "dropped",
    reason
  } satisfies StepOutcome;
}

function toStep(json: JsonObject) {
  const rawFile = typeof json["file"] === "string" ? json["file"] : "";
  const file = projectPath(rawFile);
  if (file === undefined) {
    return dropped(`/file: '${rawFile}' is not a path inside the project`);
  }

  const lines = rangeOf(json);
  if (lines === undefined) {
    return dropped("/endLine: ends before the step starts");
  }

  const title = text({
    json,
    name: "title"
  });
  if (title === undefined) {
    return dropped("/title: is blank");
  }

  const explanation = text({
    json,
    name: "explanation"
  });
  if (explanation === undefined) {
    return dropped("/explanation: is blank");
  }

  const mermaid = text({
    json,
    name: "mermaid"
  });
  return {
    kind: "kept",
    step: {
      file,
      lines,
      title,
      explanation,
      mermaid: mermaid === undefined ? undefined : unfenceMermaid(mermaid),
      narration:
        text({
          json,
          name: "narration"
        }) ?? title,
      area:
        areaName(
          text({
            json,
            name: "area"
          })
        ) ?? inferredAreaName(file),
      focus: focusRanges({
        json,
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
  const result = validate({
    name: "walkthrough",
    value: json
  });
  const errors = result.kind === "invalid" ? result.errors : [];
  const isBlockInvalid = errors.some(
    error =>
      violationIndexUnder({
        error,
        prefix: STEPS_POINTER
      }) === undefined
  );
  const rawSteps = json["steps"];
  const isUnusableBlock = isBlockInvalid || !Array.isArray(rawSteps);
  if (isUnusableBlock) {
    return undefined;
  }

  const items: readonly unknown[] = rawSteps;
  const steps = items.flatMap((item, index) => {
    const hasViolations =
      reasonsFor({
        errors,
        prefix: STEPS_POINTER,
        index
      }).length > 0;
    const isRejectedStep = hasViolations || !isRecord(item);
    if (isRejectedStep) {
      return [] satisfies WalkthroughStep[];
    }

    const outcome = toStep(item);
    return (outcome.kind === "kept" ? [outcome.step] : []) satisfies WalkthroughStep[];
  });
  if (steps.length === 0) {
    return undefined;
  }

  return {
    title:
      text({
        json,
        name: "title"
      }) ?? DEFAULT_TITLE,
    summary:
      text({
        json,
        name: "summary"
      }) ?? "",
    steps
  } satisfies Walkthrough | undefined;
}
