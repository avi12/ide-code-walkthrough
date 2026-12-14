// The instructions sent to the agent; the answer format here is what `walkthrough-parser.ts` reads.
import type { ReliedPath, Walkthrough, WalkthroughStep } from "@/shared/src/model.ts";

export const BLOCK_TAG = "walkthrough";

function joinLines(...lines: readonly string[]) {
  return lines.join("\n");
}

const FORMAT = joinLines(
  "## Answer format",
  "Write a short prose answer first (a few sentences: the big picture, in plain words).",
  `Then end your answer with exactly one fenced code block tagged \`${BLOCK_TAG}\` that holds only JSON:`,
  "",
  "```" + BLOCK_TAG,
  "{",
  '  "title": "How <the feature> works",',
  '  "summary": "One or two sentences on the whole flow.",',
  '  "steps": [',
  "    {",
  '      "file": "src/app/Main.kt",',
  '      "area": "Backend",',
  '      "startLine": 12,',
  '      "endLine": 30,',
  '      "title": "Entry point: the command is registered",',
  '      "explanation": "Markdown. Why this code matters and how it works, then what it hands to the next step.",',
  '      "mermaid": "sequenceDiagram\\n  User->>App: click\\n  App->>Api: fetch",',
  '      "narration": "Two to four plain spoken sentences about this step.",',
  '      "focus": [{"startLine": 14, "endLine": 18}, {"startLine": 20, "endLine": 30}]',
  "    }",
  "  ]",
  "}",
  "```",
  "",
  "Rules for the block:",
  "- `file` is relative to the project root, with forward slashes, and must exist.",
  "- Every step has an `area`: a short label (one to three words) for the part of the system the step is in: Frontend,",
  "  Backend, Data and so on, or this project's own parts (for a browser extension: Content script, Main world,",
  "  Background). Walk the flow in the order it runs, so it reads from one part into the next.",
  "- `startLine` and `endLine` are 1-based and inclusive. Keep each range small and focused on the code",
  "  that matters (usually under 40 lines). Re-read the file to verify the numbers before you answer.",
  "- Order the steps the way the code runs, from the entry point forwards; usually 3 to 10 steps.",
  "- `explanation` is markdown: why the code is there, how it works, and how it leads to the next step.",
  "  Name functions and types in backticks; do not paste the whole range back.",
  "- `mermaid` is optional: add Mermaid source (a sequenceDiagram or a flowchart) only when a diagram",
  "  makes the step clearer; otherwise omit the field.",
  "- `narration` is read aloud: 2 to 4 plain spoken sentences, no code, symbols, file paths or markdown.",
  "- `focus` is optional: one line range per sentence of `narration`, in the same order and each inside the",
  "  step's own range, so the code the voice is talking about lights up while it speaks.",
  "- The block must be valid JSON: escape quotes and newlines inside strings. Nothing comes after the block."
);

const RULES = joinLines(
  "You are explaining how code in this project works, as a guided walkthrough shown beside the code in the IDE.",
  "Work strictly read-only: read, list and search files only. Never create, edit, move or delete anything,",
  "and never run commands that change state."
);

const EXPLORE = joinLines(
  "## How to explore",
  "- Find the true entry point of what is asked: a main function, an HTTP route, a CLI command, a UI event",
  "  handler, a scheduled job, a test that exercises it.",
  "- Trace forward from there through the real call chain, reading each function you mention.",
  "  Prefer what the code does over what names suggest; follow interfaces to their implementations.",
  "- Stop at the boundary that answers the question (a library call, the network, storage)."
);

const FOLLOW_UP = joinLines(
  "This is a follow-up in the same conversation. Answer the reply directly. Only when your answer walks",
  `through code again (a new or corrected flow), end it with a new \`${BLOCK_TAG}\` block in the format below;`,
  "otherwise answer in prose with no block."
);

function sections(...parts: readonly (string | undefined)[]) {
  return parts.filter((part): part is string => part !== undefined).join("\n\n");
}

export function questionPrompt(text: string) {
  return sections(RULES, EXPLORE, FORMAT, `## The question\n${text}`);
}

export function followUpPrompt({ text, step }: { text: string; step: WalkthroughStep | undefined }) {
  const about = step === undefined ? undefined : `The user is replying about ${stepName(step)}.`;
  return sections(RULES, FOLLOW_UP, about, FORMAT, `## The reply\n${text}`);
}

const STEP_QUESTION = joinLines(
  "This is a question about one step of the walkthrough, asked in the conversation kept under that step.",
  `Answer it directly in short markdown prose. Do not write a \`${BLOCK_TAG}\` block.`
);

function stepName(step: WalkthroughStep) {
  return `the walkthrough step "${step.title}" (\`${step.file}\`, lines ${step.lines.start}-${step.lines.end})`;
}

function threadText(step: WalkthroughStep) {
  return step.thread?.map(message => `${message.role}: ${message.text}`).join("\n\n");
}

/** A question about `step`; its earlier thread comes along, as the agent may be another one by now. */
export function stepQuestionPrompt({ text, step }: { text: string; step: WalkthroughStep }) {
  const earlier = threadText(step);
  return sections(
    RULES,
    STEP_QUESTION,
    `The question is about ${stepName(step)}.`,
    `## The step's explanation\n${step.explanation}`,
    earlier === undefined ? undefined : `## Said so far\n${earlier}`,
    `## The question\n${text}`
  );
}

/** Asks a session that may edit code (PADE's) to handle `step` differently. */
export function changeRequestPrompt({ text, step }: { text: string; step: WalkthroughStep }) {
  const earlier = threadText(step);
  return sections(
    `A change is requested to the code of ${stepName(step)}.`,
    `## What the step does\n${step.explanation}`,
    earlier === undefined ? undefined : `## Discussion of the step\n${earlier}`,
    `## The change\n${text}`
  );
}

const RELOAD = joinLines(
  "Some of the code this walkthrough shows has changed since you wrote it. The steps before the changed one stay",
  "exactly as they are. Re-read the code the changed step and every later step relied on, and rewrite those steps.",
  `Answer with one \`${BLOCK_TAG}\` block in the format below that holds ONLY the replacement steps: the first one`,
  "replaces the step named below and the rest continue from it. Copy the current title and summary into the block",
  "word for word, unless the change made one of them wrong; only then rewrite that one.",
  "A listed file that no longer exists was removed or moved: follow its code to where it went, or drop the step if",
  "the code is gone."
);

function stepLine({ step, number }: { step: WalkthroughStep; number: number }) {
  return `${number}. "${step.title}" (\`${step.file}\`, lines ${step.lines.start}-${step.lines.end})`;
}

function stepLines({ steps, firstNumber }: { steps: readonly WalkthroughStep[]; firstNumber: number }) {
  return steps
    .map((step, index) =>
      stepLine({
        step,
        number: firstNumber + index
      })
    )
    .join("\n");
}

/** Asks the agent to rewrite the steps from `fromIndex` on, because the `changed` files differ from what they were. */
export function reloadPrompt({
  walkthrough,
  fromIndex,
  changed
}: {
  walkthrough: Walkthrough;
  fromIndex: number;
  changed: readonly ReliedPath[];
}) {
  const kept =
    fromIndex === 0
      ? "(none)"
      : stepLines({
          steps: walkthrough.steps.slice(0, fromIndex),
          firstNumber: 1
        });
  const later = stepLines({
    steps: walkthrough.steps.slice(fromIndex),
    firstNumber: fromIndex + 1
  });
  return sections(
    RULES,
    RELOAD,
    `## Current title and summary
Title: ${walkthrough.title}
Summary: ${walkthrough.summary}`,
    `## Steps that stay (1 to ${fromIndex})\n${kept}`,
    `## Steps to rewrite (from step ${fromIndex + 1})\n${later}`,
    `## Files that changed\n${changed.map(path => `- \`${path}\``).join("\n")}`,
    FORMAT
  );
}
