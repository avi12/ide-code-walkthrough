// Type guards for the branded model types: a value that passes is exactly what the smart constructors would build.
import type {
  AreaName,
  ChatTurn,
  LineNumber,
  LineRange,
  ProjectPath,
  Walkthrough,
  WalkthroughStep
} from "@/shared/src/model.ts";

import { MAX_AREA_NAME_LENGTH } from "./area.ts";
import { lineNumber, lineRange, projectPath } from "./brands.ts";
import { isRecord } from "./fenced-blocks.ts";

export function isLineNumber(value: unknown): value is LineNumber {
  return typeof value === "number" && lineNumber(value) === value;
}

export function isLineRange(value: unknown): value is LineRange {
  return (
    isRecord(value) &&
    isLineNumber(value["start"]) &&
    isLineNumber(value["end"]) &&
    lineRange({
      start: value["start"],
      end: value["end"]
    }) !== undefined
  );
}

export function isProjectPath(value: unknown): value is ProjectPath {
  return typeof value === "string" && projectPath(value) === value;
}

export function isAreaName(value: unknown): value is AreaName {
  return typeof value === "string" && value.trim() === value && value !== "" && value.length <= MAX_AREA_NAME_LENGTH;
}

function isOptional<T>({ value, guard }: { value: unknown; guard: (candidate: unknown) => candidate is T }) {
  return value === undefined || guard(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isContainedIn({ range, outer }: { range: LineRange; outer: LineRange }) {
  return range.start >= outer.start && range.end <= outer.end;
}

export function isWalkthroughStep(value: unknown): value is WalkthroughStep {
  if (!isRecord(value)) {
    return false;
  }

  const lines = value["lines"];
  const isInvalidSpan = !isProjectPath(value["file"]) || !isLineRange(lines);
  if (isInvalidSpan) {
    return false;
  }

  const focus = value["focus"];
  const isFocusValid =
    Array.isArray(focus) &&
    focus.every(
      (range: unknown) =>
        isLineRange(range) &&
        isContainedIn({
          range,
          outer: lines
        })
    );
  return (
    isString(value["title"]) &&
    isString(value["explanation"]) &&
    isString(value["narration"]) &&
    isOptional({
      value: value["mermaid"],
      guard: isString
    }) &&
    isOptional({
      value: value["area"],
      guard: isAreaName
    }) &&
    isFocusValid
  );
}

export function isWalkthrough(value: unknown): value is Walkthrough {
  return (
    isRecord(value) &&
    isString(value["title"]) &&
    isString(value["summary"]) &&
    Array.isArray(value["steps"]) &&
    value["steps"].every(isWalkthroughStep)
  );
}

export function isChatTurn(value: unknown): value is ChatTurn {
  return (
    isRecord(value) &&
    typeof value["id"] === "number" &&
    Number.isSafeInteger(value["id"]) &&
    (value["role"] === "user" || value["role"] === "agent") &&
    isString(value["text"]) &&
    isOptional({
      value: value["walkthrough"],
      guard: isWalkthrough
    })
  );
}
