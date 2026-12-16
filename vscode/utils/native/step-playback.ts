// Where the step's narration is, as the host that plays it reports: which sentence is spoken and whether it plays.
import type { ClipStateView, NarrationView } from "@ide-code-walkthrough/shared/protocol";
import { STEP_CLIP, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";

import { MILLISECONDS_PER_SECOND } from "@/shared/src/narration/speech/assemble.ts";
import {
  buildSentenceTimeline,
  sentenceIndexOfWord,
  type SkipDirection,
  skipTarget,
  wordIndexAt
} from "@/shared/src/narration/text/sentences.ts";
import type { Send } from "@/vscode/utils/native/pickers.ts";

/** The sentence index while none is spoken. */
const NO_SENTENCE = -1;

const MARKDOWN_SYNTAX = /[\\`*_{}[\]<>()#+\-.!|~$]/gu;

function escaped(text: string) {
  return text.replace(MARKDOWN_SYNTAX, "\\$&");
}

/** The spoken text as Markdown, with the sentence being spoken in bold. */
function subtitlesOf({
  spans,
  sentenceWords,
  sentence
}: {
  spans: NarrationView["spans"];
  sentenceWords: readonly number[];
  sentence: number;
}) {
  const sentences: string[] = [""];
  let index = 0;
  for (const span of spans) {
    const next = sentenceWords[index + 1];
    if (next !== undefined && span.word >= next) {
      index += 1;
      sentences.push("");
    }

    sentences[index] += span.text;
  }
  return sentences
    .map((text, position) => {
      const trimmed = escaped(text.replace(/\s+/gu, " ").trim());
      const isSpoken = position === sentence && trimmed !== "";
      return isSpoken ? `**${trimmed}**` : trimmed;
    })
    .join(" ");
}

/** Follows the playing narration: asks the host to play, pause and skip, and says which sentence is spoken. */
export function createStepPlayback({ send, onChange }: { send: Send; onChange: () => void }) {
  let clip: NarrationView | undefined;
  let sentenceWords: readonly number[] = [];
  let sentenceStarts: readonly number[] = [];
  let sentence: number = NO_SENTENCE;
  let position = 0;
  let isPlaying = false;

  return {
    get isPlaying() {
      return isPlaying;
    },
    get isLoaded() {
      return clip !== undefined;
    },
    get subtitles() {
      return clip === undefined
        ? undefined
        : subtitlesOf({
            spans: clip.spans,
            sentenceWords,
            sentence
          });
    },
    /** Takes the clip the host has loaded and starts it. */
    start(loaded: NarrationView) {
      clip = loaded;
      ({ sentenceWords, sentenceStarts } = buildSentenceTimeline({
        spans: loaded.spans,
        wordStarts: loaded.starts
      }));
      position = 0;
      send({
        type: WalkthroughMessage.CLIP_PLAY,
        clip: STEP_CLIP
      });
      onChange();
    },
    /** Takes the host's report of the clip, focusing the spoken sentence when it moves. */
    receive(state: ClipStateView) {
      const isForeign = state.clip !== STEP_CLIP;
      if (isForeign || clip === undefined) {
        return;
      }

      position = state.positionMs;
      const next = state.isEnded
        ? NO_SENTENCE
        : sentenceIndexOfWord({
            sentenceWords,
            wordIndex: wordIndexAt({
              starts: clip.starts,
              milliseconds: state.positionMs
            })
          });
      const isMoved = next !== sentence;
      const isChanged = isMoved || state.isPlaying !== isPlaying;
      sentence = next;
      ({ isPlaying } = state);

      if (isMoved) {
        send({
          type: WalkthroughMessage.NARRATION_FOCUS,
          sentence
        });
      }

      // The state arrives many times a second; the thread is redrawn only when what it shows differs
      if (isChanged) {
        onChange();
      }
    },
    toggle() {
      send({
        type: isPlaying ? WalkthroughMessage.CLIP_PAUSE : WalkthroughMessage.CLIP_PLAY,
        clip: STEP_CLIP
      });
    },
    skip(direction: SkipDirection) {
      const hasSentences = clip !== undefined && sentenceStarts.length > 0;
      if (!hasSentences) {
        return;
      }

      const target = skipTarget({
        sentenceStarts,
        now: position,
        direction
      });
      send({
        type: WalkthroughMessage.CLIP_SEEK,
        clip: STEP_CLIP,
        seconds: target / MILLISECONDS_PER_SECOND
      });
    },
    /** Plays the clip again from its start, whether it was playing, paused or over. */
    fromStart() {
      if (clip === undefined) {
        return;
      }

      send({
        type: WalkthroughMessage.CLIP_SEEK,
        clip: STEP_CLIP,
        seconds: 0
      });
      send({
        type: WalkthroughMessage.CLIP_PLAY,
        clip: STEP_CLIP
      });
    },
    stop() {
      if (clip !== undefined) {
        send({
          type: WalkthroughMessage.CLIP_STOP,
          clip: STEP_CLIP
        });
      }

      clip = undefined;
      sentence = NO_SENTENCE;
      isPlaying = false;
    }
  };
}

/** The step's narration as the thread follows it; see `createStepPlayback`. */
export type StepPlayback = ReturnType<typeof createStepPlayback>;
