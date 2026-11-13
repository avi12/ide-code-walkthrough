import type { TextChunk } from "./types.ts";

export const MAX_CHUNK_LENGTH = 3000;
const SENTENCE_ENDS = [". ", "! ", "? ", "\n"];
const MIN_SENTENCE_CUT_RATIO = 0.5;

function chunkEnd({ text, start, maxLength }: { text: string; start: number; maxLength: number }): number {
  const limit = Math.min(start + maxLength, text.length);
  const isLastChunk = limit === text.length;
  if (isLastChunk) {
    return limit;
  }

  const candidate = text.slice(start, limit);
  const sentenceEnd = Math.max(...SENTENCE_ENDS.map(end => candidate.lastIndexOf(end)));
  const isSentenceEndLateEnough = sentenceEnd > maxLength * MIN_SENTENCE_CUT_RATIO;
  if (isSentenceEndLateEnough) {
    return start + sentenceEnd + 1;
  }

  const space = candidate.lastIndexOf(" ");
  return space > 0 ? start + space : limit;
}

/** Our chunk size and cut points, not the service's: a sentence end past half the chunk beats the last space. */
export function splitIntoChunks(text: string, maxLength = MAX_CHUNK_LENGTH): readonly TextChunk[] {
  const chunks: TextChunk[] = [];
  let start = 0;
  while (start < text.length) {
    const end = chunkEnd({
      text,
      start,
      maxLength
    });
    const chunk = text.slice(start, end);
    if (chunk.trim() !== "") {
      chunks.push({
        text: chunk,
        start
      });
    }

    start = end;
  }
  return chunks;
}

/** Word boundaries name the spoken word but not where it sits, so each is found after the previous one. */
export function createWordLocator(text: string, start = 0): (word: string) => number | undefined {
  let cursor = start;
  return word => {
    const index = text.indexOf(word, cursor);
    if (index < 0) {
      return undefined;
    }

    cursor = index + word.length;
    return index;
  };
}
