import type { VoiceCommand } from "./vocabulary.ts";

/**
 * The spoken-cue protocol: glic has no function calling, so the brief asks Gemini to say one of these fixed English
 * phrases whenever it wants the IDE to act, and {@link parseCues} finds them in Gemini's captions. The one list both use.
 */
export const VOICE_CUES = [
  {
    id: "walkThrough",
    phrase: "Starting a walkthrough"
  },
  {
    id: "nextStep",
    phrase: "Showing the next step"
  },
  {
    id: "previousStep",
    phrase: "Showing the previous step"
  },
  {
    id: "goToStep",
    phrase: "Showing step"
  },
  {
    id: "askAgent",
    phrase: "Asking the coding agent"
  },
  {
    id: "sendToPade",
    phrase: "Sending to PADE"
  },
  {
    id: "stop",
    phrase: "Stopping the walkthrough"
  },
  {
    id: "endVoiceSession",
    phrase: "Ending the voice session"
  }
] as const;

export type VoiceCue = (typeof VOICE_CUES)[number];

const WORD_VARIANTS: Readonly<Record<string, string>> = { walkthrough: "walk[\\s-]?through" };

function escapeRegex(text: string) {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

/** Case and spacing do not matter, and captions may write "walkthrough" as "walk-through" or "walk through". */
function patternOf(cue: VoiceCue) {
  const words = cue.phrase.split(" ").map(word => WORD_VARIANTS[word.toLowerCase()] ?? escapeRegex(word));
  return new RegExp(String.raw`\b${words.join(String.raw`\s+`)}\b`, "gi");
}

const PATTERNS: readonly (readonly [VoiceCue, RegExp])[] = VOICE_CUES.map(cue => [cue, patternOf(cue)] as const);

const LEAD = /^[\s:,;\-\u{2013}\u{2014}]+/u;
const LEADING_PREPOSITION = /^(about|on|for|of)\s+/i;
const SENTENCE_END = /[.!?](?=\s|$)/;
const TRAILING_FULL_STOP = /[.!]+$/;
const NUMBER = /^\s*(?:number\s+)?(\d+|[a-z]+)\b/i;
const NUMBER_WORDS: ReadonlyMap<string, number> = new Map(
  [
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
    "twenty"
  ].map((word, index) => [word, index + 1] as const)
);
const MAX_TEXT_CHARS = 600;
const CURLY_APOSTROPHE = "’";

interface Found {
  readonly cue: VoiceCue;
  readonly start: number;
  readonly end: number;
}

/** The words after a cue up to the end of their sentence, keeping a question mark. */
function sentence(after: string) {
  const rest = after.replace(LEAD, "").replace(LEADING_PREPOSITION, "");
  const endMatch = SENTENCE_END.exec(rest);
  const end = endMatch === null ? rest.length : endMatch.index + 1;
  const text = rest.slice(0, end).trim().replace(TRAILING_FULL_STOP, "").trim().slice(0, MAX_TEXT_CHARS);
  return text === "" ? undefined : text;
}

function stepNumber(after: string) {
  const word = NUMBER.exec(after)?.[1]?.toLowerCase();
  if (word === undefined) {
    return undefined;
  }

  const number = /^\d+$/.test(word) ? Number(word) : NUMBER_WORDS.get(word);
  const isPositive = number !== undefined && number >= 1;
  return isPositive ? number : undefined;
}

function commandOf({ cue, after }: { cue: VoiceCue; after: string }) {
  switch (cue.id) {
    case "walkThrough": {
      const question = sentence(after);
      return (
        question === undefined
          ? undefined
          : {
              kind: "walkThrough",
              question
            }
      ) satisfies VoiceCommand | undefined;
    }
    case "nextStep":
      return { kind: "nextStep" } satisfies VoiceCommand | undefined;
    case "previousStep":
      return { kind: "previousStep" } satisfies VoiceCommand | undefined;
    case "goToStep": {
      const number = stepNumber(after);
      return (
        number === undefined
          ? undefined
          : {
              kind: "goToStep",
              stepIndex: number - 1
            }
      ) satisfies VoiceCommand | undefined;
    }
    case "askAgent": {
      const text = sentence(after);
      return (
        text === undefined
          ? undefined
          : {
              kind: "reply",
              text,
              isToPade: false
            }
      ) satisfies VoiceCommand | undefined;
    }
    case "sendToPade": {
      const text = sentence(after);
      return (
        text === undefined
          ? undefined
          : {
              kind: "reply",
              text,
              isToPade: true
            }
      ) satisfies VoiceCommand | undefined;
    }
    case "stop":
      return { kind: "stop" } satisfies VoiceCommand | undefined;
    case "endVoiceSession":
      return { kind: "endVoiceSession" } satisfies VoiceCommand | undefined;
  }
}

/** Finds the cues in one of Gemini's caption lines, in the order Gemini said them. Pure. */
export function parseCues(line: string) {
  const text = line.replaceAll(CURLY_APOSTROPHE, "'").replaceAll(/\s+/g, " ");
  const found: Found[] = PATTERNS.flatMap(([cue, pattern]) =>
    [...text.matchAll(pattern)].map(match => ({
      cue,
      start: match.index,
      end: match.index + match[0].length
    }))
  ).toSorted((first, second) => first.start - second.start);
  return found.flatMap((cue, index) => {
    const nextStart = found[index + 1]?.start ?? text.length;
    const command = commandOf({
      cue: cue.cue,
      after: text.slice(cue.end, nextStart)
    });
    return command === undefined ? [] : [command];
  });
}
