import { createHash } from "node:crypto";
import type { ChatTurn, LineRange, StepCursor, Walkthrough, WalkthroughStep } from "@/shared/src/model.ts";
import type { GlicView, ViewBlock } from "./protocol.ts";

/** The part of the session the view reads; the extension's `SessionSnapshot` satisfies it. */
export interface ViewSnapshot {
  readonly turns: readonly ChatTurn[];
  readonly cursor: StepCursor | undefined;
  readonly isBusy: boolean;
}

export const EMPTY_VIEW_SNAPSHOT: ViewSnapshot = { turns: [], cursor: undefined, isBusy: false };

/** One numbered source line of the step on screen. */
export interface CodeLine {
  readonly number: number;
  readonly text: string;
}

export const BASE_TITLE = "Code Walkthrough";
const STEP_SUMMARY_CHARS = 400;
const MAX_CODE_LINES = 80;
const ID_HEX_CHARS = 16;

const MAX_FIELD_CHARS = 1500;

/** The text trimmed and cut to `limit` characters, with an ellipsis when it was cut. */
const capped = (text: string, limit: number = MAX_FIELD_CHARS): string => {
  const trimmed = text.trim();
  return trimmed.length > limit ? `${trimmed.slice(0, limit)}...` : trimmed;
};

const heading = (text: string): ViewBlock => ({ kind: "heading", text });
const paragraph = (text: string): ViewBlock => ({ kind: "paragraph", text });

const walkthroughOnScreen = (snapshot: ViewSnapshot): Walkthrough | undefined => {
  const { cursor } = snapshot;
  return cursor === undefined ? undefined : snapshot.turns.find((turn) => turn.id === cursor.turn)?.walkthrough;
};

export const stepOnScreen = (snapshot: ViewSnapshot): WalkthroughStep | undefined =>
  snapshot.cursor === undefined ? undefined : walkthroughOnScreen(snapshot)?.steps[snapshot.cursor.stepIndex];

export const viewTitle = (snapshot: ViewSnapshot): string => {
  const walkthrough = walkthroughOnScreen(snapshot);
  return walkthrough === undefined ? BASE_TITLE : `${BASE_TITLE}: ${walkthrough.title}`;
};

const lineSpan = (lines: LineRange): string =>
  lines.start === lines.end ? `line ${lines.start}` : `lines ${lines.start} to ${lines.end}`;

const numbered = (code: readonly CodeLine[]): string => {
  const shown = code.slice(0, MAX_CODE_LINES);
  const width = Math.max(...shown.map((line) => String(line.number).length));
  const lines = shown.map((line) => `${String(line.number).padStart(width)}  ${line.text}`);
  const hidden = code.length - shown.length;
  return (hidden > 0 ? [...lines, `(${hidden} more lines)`] : lines).join("\n");
};

const stepSummary = (index: number, step: WalkthroughStep): string =>
  `Step ${index + 1}: ${step.title}, in ${step.file}, ${lineSpan(step.lines)}. ${capped(step.explanation, STEP_SUMMARY_CHARS)}`;

const walkthroughBlocks = (
  walkthrough: Walkthrough,
  snapshot: ViewSnapshot,
  code: readonly CodeLine[] | undefined
): ViewBlock[] => {
  const step = stepOnScreen(snapshot);
  const index = snapshot.cursor?.stepIndex ?? 0;
  const count = walkthrough.steps.length;
  const blocks: ViewBlock[] = [
    heading(`Walkthrough: ${walkthrough.title}`),
    paragraph(`${count} steps. ${capped(walkthrough.summary)}`)
  ];
  if (step !== undefined) {
    blocks.push(
      heading(`On screen: step ${index + 1} of ${count}, ${step.title}`),
      paragraph(`In ${step.file}, ${lineSpan(step.lines)}.`)
    );
    if (code !== undefined && code.length > 0) {
      blocks.push(paragraph(`Code, each line after its number:\n${numbered(code)}`));
    }
    blocks.push(paragraph(`Explanation: ${capped(step.explanation)}`), paragraph(`Spoken version: ${capped(step.narration)}`));
  }
  blocks.push(heading("Every step"), ...walkthrough.steps.map((each, stepIndex) => paragraph(stepSummary(stepIndex, each))));
  return blocks;
};

/** The newest agent answer when it came without a walkthrough, e.g. a reply to a follow-up. */
const latestAnswer = (snapshot: ViewSnapshot): ViewBlock[] => {
  const answer = snapshot.turns.findLast((turn) => turn.role === "agent");
  if (answer === undefined) {
    return [];
  }
  const isPlainAnswer = answer.walkthrough === undefined && answer.id !== snapshot.cursor?.turn;
  return isPlainAnswer ? [heading("The coding agent's latest answer"), paragraph(capped(answer.text))] : [];
};

const idOf = (title: string, blocks: readonly ViewBlock[]): string => {
  const digest = createHash("sha256");
  digest.update(title);
  for (const block of blocks) {
    digest.update("\u0000");
    digest.update(block.kind);
    digest.update("\u0000");
    digest.update(block.text);
  }
  return digest.digest("hex").slice(0, ID_HEX_CHARS);
};

/** The IDE as Gemini reads it, from the session and the code of the step on screen. Pure apart from hashing. */
export const buildView = (snapshot: ViewSnapshot, code: readonly CodeLine[] | undefined): GlicView => {
  const walkthrough = walkthroughOnScreen(snapshot);
  const blocks: ViewBlock[] = [
    heading(`${BASE_TITLE}, in the user's IDE`),
    ...(walkthrough === undefined
      ? [paragraph("No walkthrough is on screen yet.")]
      : walkthroughBlocks(walkthrough, snapshot, code)),
    ...latestAnswer(snapshot),
    ...(snapshot.isBusy ? [paragraph("The coding agent is still working on the user's latest request.")] : [])
  ];
  const title = viewTitle(snapshot);
  return { id: idOf(title, blocks), title, blocks };
};
