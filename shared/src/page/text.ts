// Small pure helpers for wording what the pages show.
import { formatRelativeTime, getLocale, translate, translatePlural } from "@/shared/src/i18n/index.ts";
import type { AreaView } from "@/shared/src/protocol/index.ts";

const HASH_MULTIPLIER = 31;
const HASH_SEED = 7;
const HUE_DEGREES = 360;

/** The hue (degrees) a project's own area gets from its text, stable across runs. */
export function areaHue(label: string) {
  return [...label].reduce(
    (total, character) => (total * HASH_MULTIPLIER + character.charCodeAt(0)) % HUE_DEGREES,
    HASH_SEED
  );
}

export function isCommonArea(area: AreaView) {
  return area.id !== "";
}

/** "2 hours ago", "yesterday", in the locale's own words; a minute at the least. */
export function agoText({ time, now, locale = getLocale() }: { time: number; now: number; locale?: string }) {
  return formatRelativeTime({
    time,
    now,
    locale
  });
}

const WALKTHROUGH_FENCE = "```walkthrough";

export interface StreamingSplit {
  readonly prose: string;
  readonly stepsSoFar: number | undefined;
}

/** The prose streams as formatted text; the walkthrough JSON never shows raw, only how far it has got. */
export function splitStreaming(text: string) {
  const fenceAt = text.indexOf(WALKTHROUGH_FENCE);
  if (fenceAt === -1) {
    return {
      prose: text,
      stepsSoFar: undefined
    } satisfies StreamingSplit;
  }

  const stepsSoFar = (text.slice(fenceAt).match(/"startLine"/g) ?? []).length;
  return {
    prose: text.slice(0, fenceAt),
    stepsSoFar
  } satisfies StreamingSplit;
}

export function streamingNote(stepsSoFar: number) {
  if (stepsSoFar === 0) {
    return translate("streaming_writing");
  }

  return translatePlural({
    name: "streaming_steps",
    count: stepsSoFar
  });
}

/** Enter sends; Shift+Enter (and an IME composition) does not. */
export function isSendKey(event: { key: string; shiftKey: boolean; isComposing: boolean }) {
  return event.key === "Enter" && !event.shiftKey && !event.isComposing;
}

/** A step's `path:lines` without the folders: what fits on a narrow row. */
export function fileNameOf(location: string) {
  return location.slice(Math.max(location.lastIndexOf("/"), location.lastIndexOf("\\")) + 1);
}
