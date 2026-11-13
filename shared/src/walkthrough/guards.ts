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

export const isLineNumber = (value: unknown): value is LineNumber =>
  typeof value === "number" && lineNumber(value) === value;

export const isLineRange = (value: unknown): value is LineRange =>
  isRecord(value) &&
  isLineNumber(value["start"]) &&
  isLineNumber(value["end"]) &&
  lineRange(value["start"], value["end"]) !== undefined;

export const isProjectPath = (value: unknown): value is ProjectPath =>
  typeof value === "string" && projectPath(value) === value;

export const isAreaName = (value: unknown): value is AreaName =>
  typeof value === "string" && value.trim() === value && value !== "" && value.length <= MAX_AREA_NAME_LENGTH;

const isOptional = <T>(value: unknown, guard: (candidate: unknown) => candidate is T): boolean =>
  value === undefined || guard(value);

const isString = (value: unknown): value is string => typeof value === "string";

const isContainedIn = (range: LineRange, outer: LineRange): boolean =>
  range.start >= outer.start && range.end <= outer.end;

export const isWalkthroughStep = (value: unknown): value is WalkthroughStep => {
  if (!isRecord(value) || !isProjectPath(value["file"]) || !isLineRange(value["lines"])) {
    return false;
  }

  const lines = value["lines"];
  const focus = value["focus"];
  const isFocusValid =
    Array.isArray(focus) && focus.every((range: unknown) => isLineRange(range) && isContainedIn(range, lines));
  return (
    isString(value["title"]) &&
    isString(value["explanation"]) &&
    isString(value["narration"]) &&
    isOptional(value["mermaid"], isString) &&
    isOptional(value["area"], isAreaName) &&
    isFocusValid
  );
};

export const isWalkthrough = (value: unknown): value is Walkthrough =>
  isRecord(value) &&
  isString(value["title"]) &&
  isString(value["summary"]) &&
  Array.isArray(value["steps"]) &&
  value["steps"].every(isWalkthroughStep);

export const isChatTurn = (value: unknown): value is ChatTurn =>
  isRecord(value) &&
  typeof value["id"] === "number" &&
  Number.isSafeInteger(value["id"]) &&
  (value["role"] === "user" || value["role"] === "agent") &&
  isString(value["text"]) &&
  isOptional(value["walkthrough"], isWalkthrough);
