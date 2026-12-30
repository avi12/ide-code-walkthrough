// Reads the `walkthrough` block `walkthrough-prompt.ts` asks for, dropping the steps that do not validate.
import type { Walkthrough } from "@/shared/src/model.ts";

import { findFencedBlocks, firstJsonObject, OPENING_FENCE, splitLines } from "./fenced-blocks.ts";
import type { FencedBlock, JsonObject } from "./fenced-blocks.ts";
import { toWalkthrough } from "./walkthrough-json.ts";
import { BLOCK_TAG } from "./walkthrough-prompt.ts";

/** An agent answer split into the prose to show in the chat and the walkthrough it carried, if any. */
interface ParsedAnswer {
  readonly prose: string;
  readonly walkthrough: Walkthrough | undefined;
}

const EXCESS_BLANK_LINES = /\n{3,}/g;
const UNTAGGED: ReadonlySet<string> = new Set(["", "json", "jsonc"]);

function findBlock(lines: readonly string[]) {
  const blocks = findFencedBlocks(lines);
  const tagged = blocks.findLast(block => block.tag.toLowerCase() === BLOCK_TAG);
  return (tagged ??
    blocks.findLast(block => UNTAGGED.has(block.tag.toLowerCase()) && block.content.includes('"steps"'))) satisfies
    | FencedBlock
    | undefined;
}

/**
 * When the block's own content is not JSON (a string held a raw line of backticks that looked like the
 * closing fence), the JSON may run on: read from the opening fence to the end and cut at the last fence.
 */
function unfencedRemainder({ lines, block }: { lines: readonly string[]; block: FencedBlock }) {
  const lastFence = lines.findLastIndex((line, index) => index > block.firstLine && OPENING_FENCE.test(line));
  const isClosed = lastFence !== -1;
  return {
    ...block,
    endLine: isClosed ? lastFence + 1 : lines.length,
    content: lines.slice(block.firstLine + 1, isClosed ? lastFence : lines.length).join("\n")
  } satisfies FencedBlock;
}

export function parseAnswer(agentText: string) {
  const lines = splitLines(agentText);
  const found = findBlock(lines);
  const asProse: ParsedAnswer = {
    prose: agentText.trim(),
    walkthrough: undefined
  };
  if (found === undefined) {
    return asProse;
  }

  const block =
    firstJsonObject(found.content) === undefined
      ? unfencedRemainder({
          lines,
          block: found
        })
      : found;
  const json: JsonObject | undefined = firstJsonObject(block.content);
  const walkthrough = json === undefined ? undefined : toWalkthrough(json);
  if (walkthrough === undefined) {
    return asProse;
  }

  const remaining = [...lines.slice(0, block.firstLine), ...lines.slice(block.endLine)];
  return {
    prose: remaining.join("\n").replace(EXCESS_BLANK_LINES, "\n\n").trim(),
    walkthrough
  } satisfies ParsedAnswer;
}
