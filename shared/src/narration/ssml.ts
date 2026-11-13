import type { VoiceName } from "@/shared/src/model.ts";
import type { RatePercent } from "./types.ts";

const XML_ESCAPES: Readonly<Record<string, string>> = {
  "<": "&lt;",
  ">": "&gt;",
  "&": "&amp;",
  "\"": "&quot;",
  "'": "&apos;"
};
const XML_UNESCAPES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(XML_ESCAPES).map(([character, entity]) => [entity, character])
);
const XML_ENTITIES = /&(?:lt|gt|amp|quot|apos);/g;

const STRAIGHT_QUOTES: Readonly<Record<string, string>> = {
  "‘": "'",
  "’": "'",
  "‛": "'",
  "‚": "'",
  "′": "'",
  "“": "\"",
  "”": "\"",
  "„": "\"",
  "‟": "\"",
  "″": "\""
};
const TYPOGRAPHIC_QUOTES = /[‘’‛‚′“”„‟″]/g;
const LAST_CONTROL_BELOW_TAB = 0x08;
const FIRST_CONTROL_AFTER_CARRIAGE_RETURN = 0x0e;
const LAST_CONTROL = 0x1f;

function isNonWhitespaceControl(character: string): boolean {
  const code = character.charCodeAt(0);
  return code <= LAST_CONTROL_BELOW_TAB || (code >= FIRST_CONTROL_AFTER_CARRIAGE_RETURN && code <= LAST_CONTROL);
}

const SSML_NAMESPACE = "http://www.w3.org/2001/10/synthesis";
const LOCALE_SEPARATOR = "-";
const VOICE_LOCALE_PARTS = 2;

/** Same length in, same length out, so text offsets carry over from the sanitized text to the original. */
export function sanitizeText(text: string): string {
  return [...text]
    .map(character => (isNonWhitespaceControl(character) ? " " : character))
    .join("")
    .replace(TYPOGRAPHIC_QUOTES, quote => STRAIGHT_QUOTES[quote] ?? quote);
}

export function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, character => XML_ESCAPES[character] ?? character);
}

/** Word boundaries echo the spoken text as it was escaped in the SSML. */
export function unescapeXml(text: string): string {
  return text.replace(XML_ENTITIES, entity => XML_UNESCAPES[entity] ?? entity);
}

/** A voice's short name starts with its locale, e.g. `en-US-AriaNeural`. */
export function voiceLocale(voice: VoiceName): string {
  return voice.split(LOCALE_SEPARATOR).slice(0, VOICE_LOCALE_PARTS).join(LOCALE_SEPARATOR);
}

/** The rate travels as the documented relative percentage; pitch and volume stay neutral. */
export function buildSsml({ text, voice, rate }: {
  text: string;
  voice: VoiceName;
  rate: RatePercent;
}): string {
  const sign = rate < 0 ? "" : "+";
  return `<speak version='1.0' xmlns='${SSML_NAMESPACE}' xml:lang='${voiceLocale(voice)}'>`
    + `<voice name='${escapeXml(voice)}'>`
    + `<prosody pitch='+0Hz' rate='${sign}${rate}%' volume='+0%'>`
    + escapeXml(sanitizeText(text))
    + `</prosody></voice></speak>`;
}
