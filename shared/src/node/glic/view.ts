import { createHash } from "node:crypto";

import type { ChatTurn, LineRange, StepCursor, Walkthrough, WalkthroughStep } from "@/shared/src/model.ts";

import type { GlicView, ViewBlock } from "./protocol.ts";

/** The part of the session the view reads; the extension's `SessionSnapshot` satisfies it. */
export interface ViewSnapshot {
  readonly turns: readonly ChatTurn[];
  readonly cursor: StepCursor | undefined;
  readonly isBusy: boolean;
}

export const EMPTY_VIEW_SNAPSHOT: ViewSnapshot = {
  turns: [],
  cursor: undefined,
  isBusy: false
};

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
function capped({ text, limit = MAX_FIELD_CHARS }: { text: string; limit?: number }) {
  const trimmed = text.trim();
  return trimmed.length > limit ? `${trimmed.slice(0, limit)}...` : trimmed;
}

function heading(text: string) {
  return {
    kind: "heading",
    text
  } satisfies ViewBlock;
}
function paragraph(text: string) {
  return {
    kind: "paragraph",
    text
  } satisfies ViewBlock;
}

function walkthroughOnScreen(snapshot: ViewSnapshot) {
  const { cursor } = snapshot;
  return (
    cursor === undefined ? undefined : snapshot.turns.find(turn => turn.id === cursor.turn)?.walkthrough
  ) satisfies Walkthrough | undefined;
}

export function stepOnScreen(snapshot: ViewSnapshot) {
  return (
    snapshot.cursor === undefined ? undefined : walkthroughOnScreen(snapshot)?.steps[snapshot.cursor.stepIndex]
  ) satisfies WalkthroughStep | undefined;
}

export function viewTitle(snapshot: ViewSnapshot) {
  const walkthrough = walkthroughOnScreen(snapshot);
  return walkthrough === undefined ? BASE_TITLE : `${BASE_TITLE}: ${walkthrough.title}`;
}

function lineSpan(lines: LineRange) {
  return lines.start === lines.end ? `line ${lines.start}` : `lines ${lines.start} to ${lines.end}`;
}

function numbered(code: readonly CodeLine[]) {
  const shown = code.slice(0, MAX_CODE_LINES);
  const width = Math.max(...shown.map(line => String(line.number).length));
  const lines = shown.map(line => `${String(line.number).padStart(width)}  ${line.text}`);
  const hidden = code.length - shown.length;
  return (hidden > 0 ? [...lines, `(${hidden} more lines)`] : lines).join("\n");
}

function stepSummary({ index, step }: { index: number; step: WalkthroughStep }) {
  return `Step ${index + 1}: ${step.title}, in ${step.file}, ${lineSpan(step.lines)}. ${capped({
    text: step.explanation,
    limit: STEP_SUMMARY_CHARS
  })}`;
}

function walkthroughBlocks({
  walkthrough,
  snapshot,
  code
}: {
  walkthrough: Walkthrough;
  snapshot: ViewSnapshot;
  code: readonly CodeLine[] | undefined;
}) {
  const step = stepOnScreen(snapshot);
  const index = snapshot.cursor?.stepIndex ?? 0;
  const count = walkthrough.steps.length;
  const blocks: ViewBlock[] = [
    heading(`Walkthrough: ${walkthrough.title}`),
    paragraph(`${count} steps. ${capped({ text: walkthrough.summary })}`)
  ];
  if (step !== undefined) {
    blocks.push(
      heading(`On screen: step ${index + 1} of ${count}, ${step.title}`),
      paragraph(`In ${step.file}, ${lineSpan(step.lines)}.`)
    );
    const hasCode = code !== undefined && code.length > 0;
    if (hasCode) {
      blocks.push(paragraph(`Code, each line after its number:\n${numbered(code)}`));
    }

    blocks.push(
      paragraph(`Explanation: ${capped({ text: step.explanation })}`),
      paragraph(`Spoken version: ${capped({ text: step.narration })}`)
    );
  }

  blocks.push(
    heading("Every step"),
    ...walkthrough.steps.map((each, stepIndex) =>
      paragraph(
        stepSummary({
          index: stepIndex,
          step: each
        })
      )
    )
  );
  return blocks;
}

/** The newest agent answer when it came without a walkthrough, e.g. a reply to a follow-up. */
function latestAnswer(snapshot: ViewSnapshot) {
  const answer = snapshot.turns.findLast(turn => turn.role === "agent");
  if (answer === undefined) {
    return [] satisfies ViewBlock[];
  }

  const isPlainAnswer = answer.walkthrough === undefined && answer.id !== snapshot.cursor?.turn;
  return (
    isPlainAnswer ? [heading("The coding agent's latest answer"), paragraph(capped({ text: answer.text }))] : []
  ) satisfies ViewBlock[];
}

function idOf({ title, blocks }: { title: string; blocks: readonly ViewBlock[] }) {
  const digest = createHash("sha256");
  digest.update(title);
  for (const block of blocks) {
    digest.update("\u0000");
    digest.update(block.kind);
    digest.update("\u0000");
    digest.update(block.text);
  }
  return digest.digest("hex").slice(0, ID_HEX_CHARS);
}

/** The IDE as Gemini reads it, from the session and the code of the step on screen. Pure apart from hashing. */
export function buildView({ snapshot, code }: { snapshot: ViewSnapshot; code: readonly CodeLine[] | undefined }) {
  const walkthrough = walkthroughOnScreen(snapshot);
  const blocks: ViewBlock[] = [
    heading(`${BASE_TITLE}, in the user's IDE`),
    ...(walkthrough === undefined
      ? [paragraph("No walkthrough is on screen yet.")]
      : walkthroughBlocks({
          walkthrough,
          snapshot,
          code
        })),
    ...latestAnswer(snapshot),
    ...(snapshot.isBusy ? [paragraph("The coding agent is still working on the user's latest request.")] : [])
  ];
  const title = viewTitle(snapshot);
  return {
    id: idOf({
      title,
      blocks
    }),
    title,
    blocks
  } satisfies GlicView;
}
