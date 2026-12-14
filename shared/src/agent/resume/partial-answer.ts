// What of a cut-off walkthrough answer arrived whole, so only the rest has to be asked for.
import { z } from "zod";

import { walkthroughBlockStepSchema } from "@/shared/src/walkthrough/contracts/agent-blocks.ts";
import type { WalkthroughBlockStep } from "@/shared/src/walkthrough/contracts/agent-blocks.ts";

const FENCE = "```walkthrough";
const STEPS_OPENING = /"steps"\s*:\s*\[/;

export interface PartialAnswer {
  /** The text before the block. */
  readonly prose: string;
  readonly title: string | undefined;
  readonly summary: string | undefined;
  readonly steps: readonly WalkthroughBlockStep[];
}

export const NOTHING_RECEIVED: PartialAnswer = {
  prose: "",
  title: undefined,
  summary: undefined,
  steps: []
};

/** The JSON texts of the objects that are closed, in an array that may itself be cut off. */
function closedObjects(array: string) {
  const objects: string[] = [];
  let depth = 0;
  let start = 0;
  let isInString = false;
  for (let index = 0; index < array.length; index += 1) {
    const character = array[index];
    if (isInString) {
      if (character === "\\") {
        index += 1;
      } else {
        isInString = character !== '"';
      }
    } else if (character === '"') {
      isInString = true;
    } else if (character === "{") {
      if (depth === 0) {
        start = index;
      }

      depth += 1;
    } else if (character === "}") {
      depth -= 1;

      if (depth === 0) {
        objects.push(array.slice(start, index + 1));
      }
    } else if (character === "]" && depth === 0) {
      break;
    }
  }
  return objects;
}

function parsedStep(text: string) {
  try {
    const json: unknown = JSON.parse(text);
    return walkthroughBlockStepSchema.safeParse(json).data;
  } catch {
    return undefined;
  }
}

const textSchema = z.string();

function headerText({ header, name }: { header: string; name: "title" | "summary" }) {
  const quoted = new RegExp(`"${name}"\\s*:\\s*("(?:\\\\.|[^"\\\\])*")`).exec(header)?.[1];
  if (quoted === undefined) {
    return undefined;
  }

  try {
    return textSchema.safeParse(JSON.parse(quoted)).data;
  } catch {
    return undefined;
  }
}

/** Reads an answer, whole or cut off anywhere; only steps whose JSON is complete count. */
export function readPartialAnswer(text: string) {
  const fenceAt = text.indexOf(FENCE);
  const block = fenceAt === -1 ? text : text.slice(fenceAt + FENCE.length);
  const opening = STEPS_OPENING.exec(block);
  if (opening === null) {
    return NOTHING_RECEIVED;
  }

  const header = block.slice(0, opening.index);
  return {
    prose: fenceAt === -1 ? "" : text.slice(0, fenceAt).trim(),
    title: headerText({
      header,
      name: "title"
    }),
    summary: headerText({
      header,
      name: "summary"
    }),
    steps: closedObjects(block.slice(opening.index + opening[0].length)).flatMap(object => parsedStep(object) ?? [])
  } satisfies PartialAnswer;
}

/** `earlier` followed by the steps of `later`; the heading stays the one that came first. */
export function joinAnswers({ earlier, later }: { earlier: PartialAnswer; later: PartialAnswer }) {
  const received = new Set(earlier.steps.map(step => `${step.file}\n${step.title}`));
  return {
    prose: earlier.prose || later.prose,
    title: earlier.title ?? later.title,
    summary: earlier.summary ?? later.summary,
    steps: [...earlier.steps, ...later.steps.filter(step => !received.has(`${step.file}\n${step.title}`))]
  } satisfies PartialAnswer;
}

/** The answer as the agent would have written it whole. */
export function answerText({ prose, title, summary, steps }: PartialAnswer) {
  const block = JSON.stringify({
    title,
    summary,
    steps
  });
  return `${prose}\n\n${FENCE}\n${block}\n\`\`\``.trim();
}

/** The request again, asking for what is still missing. Written for the agent, so it is not translated. */
export function continuationPrompt({ prompt, received }: { prompt: string; received: PartialAnswer }) {
  const count = received.steps.length;
  if (count === 0) {
    return prompt;
  }

  const list = received.steps
    .map((step, index) => `${index + 1}. ${step.title} (${step.file}, line ${step.startLine})`)
    .join("\n");
  return `${prompt}

# Continue an interrupted answer
The connection dropped while you were answering. These ${count} steps arrived complete and are kept:
${list}
Do not write them again. Reply with one \`walkthrough\` block holding only the steps that come after step ${count}. If nothing comes after it, reply with an empty "steps" array.`;
}
