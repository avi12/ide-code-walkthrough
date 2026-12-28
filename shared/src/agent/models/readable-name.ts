// A model's id written the way its maker writes the name, for a model no tool gave a name for. It works by the shape of
// an id, not by a list of models, so one that comes out tomorrow reads as well as today's.

/** What an id has around the name: who serves it, a variant in brackets, `latest`, and the day it was made. */
const PROVIDER_PATH = /^.*\//;
const BRACKETED_VARIANT = /\[(?<variant>[^\]]+)\]$/;
const LATEST = /[-:]latest$/;
const RELEASE_DAY = /-(?<year>20\d{2})-?(?<month>\d{2})-?(?<day>\d{2})$/;

/** Between the words of an id; also between a version's two numbers, which `5-6` writes for 5.6. */
const WORD_BREAK = /[-:\s]+/;
const SPLIT_VERSION = /(?<=^|[-:\s])(?<major>\d{1,2})-(?<minor>\d{1,2})(?=$|[-:\s])/g;

/** `70b`, `8x7b`, `128k`: a size or a count, whose unit is a capital. */
const MEASURE = /^\d+(?:[.x]\d+)*[bekmt]$/i;
/** `o3`: OpenAI writes this family in lower case. */
const LOWER_CASE_FAMILY = /^o\d/;
/** `fp8`, `bf16`: a precision. */
const PRECISION = /^(?:fp|bf|int)\d+$/i;

/** Words whose capitals the word itself does not give away. */
const SPELLINGS: ReadonlyMap<string, string> = new Map(
  ["AI", "DeepSeek", "ERNIE", "GLM", "GPT", "IT", "LFM", "MAI", "MiMo", "MiniMax", "OLMo", "OSS", "VL"].map(
    spelling => [spelling.toLowerCase(), spelling] as const
  )
);
/** GPT's version is part of the word: GPT-5, not GPT 5. */
const HYPHENATED = "GPT";

function readableWord(word: string) {
  if (MEASURE.test(word)) {
    return word.slice(0, -1) + word.slice(-1).toUpperCase();
  }

  if (PRECISION.test(word)) {
    return word.toUpperCase();
  }

  if (LOWER_CASE_FAMILY.test(word)) {
    return word;
  }

  return SPELLINGS.get(word.toLowerCase()) ?? word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * A model's id as a name to read.
 *
 * @param id - The id as the tool takes it.
 * @returns The name; the id itself when nothing in it can be read as one.
 * @example
 *   readableModelName("claude-opus-5-6[1m]"); // "Claude Opus 5.6 (1M)"
 */
export function readableModelName(id: string) {
  const variant = BRACKETED_VARIANT.exec(id)?.groups?.["variant"];
  const bare = id.replace(BRACKETED_VARIANT, "").replace(PROVIDER_PATH, "").replace(LATEST, "");
  const { year, month, day } = RELEASE_DAY.exec(bare)?.groups ?? {};
  const words = bare
    .replace(RELEASE_DAY, "")
    .replaceAll(SPLIT_VERSION, "$<major>.$<minor>")
    .split(WORD_BREAK)
    .filter(Boolean)
    .map(readableWord);
  const name = words.join(" ").replace(`${HYPHENATED} `, `${HYPHENATED}-`);
  // Kept, so that two releases of one model do not read the same
  const details = [variant && readableWord(variant), year && `${year}-${month}-${day}`].filter(Boolean);
  return [name || id, ...details.map(detail => `(${detail})`)].join(" ");
}
