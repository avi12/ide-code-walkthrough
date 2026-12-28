import { TICKS_PER_SECOND } from "@/shared/src/narration/index.ts";
import type { SpokenWord } from "@/shared/src/narration/index.ts";

import { MarkKind } from "./messages.ts";
import type { WordMark } from "./messages.ts";

const LETTER = /[\p{L}\p{N}]/u;
/** The first word of a text that starts with something else, such as a quote. */
const WORD_BEHIND = /^(?<before>[^\s\p{L}\p{N}]*)(?<word>[\p{L}\p{N}\p{M}]+)/u;

interface Span {
  readonly start: number;
  readonly end: number;
}

/**
 * Puts the marks of one request together to its words. A mark counts whole characters, so an emoji is one, where a
 * string's own index counts two.
 */
export function createWordReader(text: string) {
  // Where each character starts in the string, and at the end where the string ends
  const offsets = [0];
  for (const character of text) {
    offsets.push((offsets.at(-1) ?? 0) + character.length);
  }

  const marked: {
    start: WordMark;
    end: WordMark;
  }[] = [];
  let started: WordMark | undefined;

  function offsetOf({ character }: WordMark) {
    return offsets[character] ?? text.length;
  }

  /** A word in quotes or brackets is marked by its quote alone: then the word is the one behind it, up to the next. */
  function spanOf({ start, end, limit }: Span & { limit: number }) {
    if (LETTER.test(text.slice(start, end))) {
      return {
        start,
        end
      } satisfies Span;
    }

    const behind = WORD_BEHIND.exec(text.slice(start, limit))?.groups;
    if (behind?.["word"] === undefined) {
      return undefined;
    }

    const wordStart = start + (behind["before"]?.length ?? 0);
    return {
      start: wordStart,
      end: wordStart + behind["word"].length
    } satisfies Span;
  }

  return {
    read(mark: WordMark) {
      if (mark.kind === MarkKind.WORD_START) {
        started = mark;
        return;
      }

      if (started !== undefined) {
        marked.push({
          start: started,
          end: mark
        });
        started = undefined;
      }
    },
    /** The words so far; a mark with no word to it, such as a closing quote's, is none. */
    words() {
      return marked.flatMap(({ start, end }, i) => {
        const next = marked[i + 1];
        const span = spanOf({
          start: offsetOf(start),
          end: offsetOf(end),
          limit: next === undefined ? text.length : offsetOf(next.start)
        });
        if (span === undefined) {
          return [];
        }

        return [
          {
            offsetTicks: Math.round(start.seconds * TICKS_PER_SECOND),
            durationTicks: Math.max(0, Math.round((end.seconds - start.seconds) * TICKS_PER_SECOND)),
            text: text.slice(span.start, span.end),
            chunkOffset: span.start
          } satisfies SpokenWord
        ];
      });
    }
  };
}
