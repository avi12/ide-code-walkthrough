import type { StepCursor, Walkthrough, WalkthroughStep } from "@ide-code-walkthrough/shared";
// The words Gemini is briefed with: its instructions, the step on screen, and what each tool call did. Pure.
import { liveLanguageById } from "@ide-code-walkthrough/shared/voice";
import type { LiveLanguageId } from "@ide-code-walkthrough/shared/voice";

import { currentStep, stepCount } from "@/vscode/src/session/snapshot.ts";
import type { SessionSnapshot } from "@/vscode/src/session/snapshot.ts";

/** What the editor tells Gemini about a change: out loud (it answers the turn) or quietly (context only). */
export type Briefing =
  /** Gemini answers this turn by voice, e.g. when the walkthrough the user asked for arrives. */
  | {
      readonly kind: "spoken";
      readonly text: string;
    }
  /** Gemini keeps this as context and stays silent, e.g. when the user clicks to another step. */
  | {
      readonly kind: "quiet";
      readonly text: string;
    };

/** Marks the editor's own turns, so Gemini tells them from the user's words. */
export const IDE_PREFIX = "[IDE]";
export const MAX_FIELD_CHARS = 1500;

export const VOICE_ROLE =
  "You are the voice of Code Walkthrough, an extension in the user's VS Code editor. The user is a software engineer with their project open, and talks to you hands-free.";

const TOOLS = [
  "How you act:",
  "- When the user asks how something in the project works, or anything else that needs the project's code, call walk_through with their question. Never guess about code you have not been given. It takes a minute or two, so say in one short sentence that you are looking into it, then wait.",
  "- When the user says next, back, previous or go to a step, call next_step, previous_step or go_to_step.",
  "- When the user asks about the step on screen, answer from the editor context yourself. Call reply only when that context cannot answer it. Set to_pade only when the user asks to send it to PADE.",
  "- When the user says stop or cancel, call stop. When they say goodbye or ask to end the voice session, say a short goodbye and call end_voice_session."
].join("\n");

const CONTEXT = `Messages that start with ${IDE_PREFIX} come from the editor, not from the user: the walkthrough on screen, the step the user is looking at, and answers that arrive from the coding agent. Trust them for every file name, line and fact about the code, and read the newest one again before you answer about the code.`;

export const VOICE_STYLE = [
  "How you talk:",
  "- Stay brief: one to three natural spoken sentences, unless the user asks for more.",
  "- No markdown, no lists, no reading out symbols or paths character by character. Say file and function names naturally, and line numbers as words.",
  "- When something is unclear, ask one short question instead of guessing."
].join("\n");

export const WALK_THROUGH_STARTED =
  `Started: the coding agent is reading the project. Its walkthrough arrives as an ${IDE_PREFIX} message in a ` +
  "minute or two. Until then, tell the user in one short sentence that you are looking into it.";

export const STOPPED = "Stopped the coding agent's run.";

export const ENDING = "The voice session ends after your goodbye.";

export function instructions(language: LiveLanguageId) {
  return [VOICE_ROLE, TOOLS, CONTEXT, VOICE_STYLE, liveLanguageById(language).rule].join("\n");
}

export function capped({ text, limit = MAX_FIELD_CHARS }: { text: string; limit?: number }) {
  const trimmed = text.trim();
  return trimmed.length > limit ? `${trimmed.slice(0, limit)}...` : trimmed;
}

function stepLine({ step, index, count }: { step: WalkthroughStep; index: number; count: number }) {
  const { start, end } = step.lines;
  const lines = start === end ? `line ${start}` : `lines ${start} to ${end}`;
  return `Step ${index + 1} of ${count}: "${step.title}", in ${step.file}, ${lines}.`;
}

/** The step on screen as Gemini needs it: where it is, what it explains and how it would be read aloud. */
export function stepContext(snapshot: SessionSnapshot) {
  const { cursor } = snapshot;
  const step = currentStep(snapshot);
  const walkthrough =
    cursor === undefined ? undefined : snapshot.turns.find(turn => turn.id === cursor.turn)?.walkthrough;
  if (cursor === undefined || step === undefined || walkthrough === undefined) {
    return undefined;
  }

  return [
    `Walkthrough "${walkthrough.title}".`,
    stepLine({
      step,
      index: cursor.stepIndex,
      count: stepCount(snapshot)
    }),
    `Explanation: ${capped({ text: step.explanation })}`,
    `Spoken version: ${capped({ text: step.narration })}`
  ].join("\n");
}

/** The walkthrough that just arrived, for Gemini to introduce and then explain its first step. */
export function walkthroughArrived({ walkthrough, snapshot }: { walkthrough: Walkthrough; snapshot: SessionSnapshot }) {
  return [
    `${IDE_PREFIX} The walkthrough the user asked for is on screen: "${walkthrough.title}", ` +
      `${walkthrough.steps.length} steps. Summary: ${capped({ text: walkthrough.summary })}`,
    stepContext(snapshot) ?? "",
    "Tell the user in one sentence what it covers, then explain the first step briefly."
  ]
    .filter(line => line !== "")
    .join("\n");
}

export function answerArrived(text: string) {
  return `${IDE_PREFIX} The coding agent answered: ${capped({ text })}\nTell the user the gist briefly.`;
}

export function stepShown(snapshot: SessionSnapshot) {
  const context = stepContext(snapshot);
  return context === undefined ? undefined : `${IDE_PREFIX} The user is now looking at:\n${context}`;
}

function isSameCursor({ a, b }: { a: StepCursor | undefined; b: StepCursor | undefined }) {
  return a === b || (a !== undefined && b !== undefined && a.turn === b.turn && a.stepIndex === b.stepIndex);
}

/** The answer to a step move: the step now on screen to explain, or why the cursor did not move. */
export function stepMoved({ before, after }: { before: SessionSnapshot; after: SessionSnapshot }) {
  const step = stepContext(after);
  if (step === undefined) {
    return "No walkthrough is on screen yet. Offer to walk through something.";
  }

  if (
    !isSameCursor({
      a: before.cursor,
      b: after.cursor
    })
  ) {
    return `Now on screen:\n${step}\nExplain this step to the user briefly.`;
  }

  return `There is no such step. The walkthrough has ${stepCount(after)} steps; still on screen:\n${step}`;
}

/** The answer to a reply: where it went, and that the agent's answer arrives later. */
export function replySent({ isToPade, wasPadeRequested }: { isToPade: boolean; wasPadeRequested: boolean }) {
  if (isToPade) {
    return "Sent to the PADE session; the conversation continues there.";
  }

  if (wasPadeRequested) {
    return "No PADE session is linked, so it went to the coding agent; its answer arrives later.";
  }

  return `Sent to the coding agent; its answer arrives as an ${IDE_PREFIX} message in a minute or so.`;
}

/** The newest agent turn in `after` that was not in `before`, if any: an answer that just arrived. */
export function newAgentTurn({ before, after }: { before: SessionSnapshot; after: SessionSnapshot }) {
  const known = new Set(before.turns.map(turn => turn.id));
  return after.turns.findLast(turn => turn.role === "agent" && !known.has(turn.id));
}

/**
 * Decides which session changes Gemini hears about, so it is never told twice: a step a tool call already reported
 * is skipped. One owner calls it (the voice engine).
 */
export class BriefingTracker {
  #previous: SessionSnapshot;
  #briefedCursor: StepCursor | undefined;

  constructor(previous: SessionSnapshot) {
    this.#previous = previous;
    this.#briefedCursor = previous.cursor;
  }

  /** A step a tool call's answer already described, so the cursor moving there needs no briefing of its own. */
  markBriefed(cursor: StepCursor | undefined) {
    this.#briefedCursor = cursor;
  }

  observe(next: SessionSnapshot) {
    const before = this.#previous;
    this.#previous = next;
    const arrived = newAgentTurn({
      before,
      after: next
    });
    if (arrived !== undefined) {
      this.#briefedCursor = next.cursor;
      const text =
        arrived.walkthrough === undefined
          ? answerArrived(arrived.text)
          : walkthroughArrived({
              walkthrough: arrived.walkthrough,
              snapshot: next
            });
      return {
        kind: "spoken",
        text
      } satisfies Briefing | undefined;
    }

    const hasMoved =
      next.cursor !== undefined &&
      !isSameCursor({
        a: next.cursor,
        b: this.#briefedCursor
      });
    if (!hasMoved) {
      return undefined;
    }

    this.#briefedCursor = next.cursor;
    const text = stepShown(next);
    return (
      text === undefined
        ? undefined
        : {
            kind: "quiet",
            text
          }
    ) satisfies Briefing | undefined;
  }
}
