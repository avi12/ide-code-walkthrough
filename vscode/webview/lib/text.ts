// Small pure helpers for wording what the pages show.
import type { AreaView } from "@ide-code-walkthrough/shared/protocol";

/** The hue (degrees) a project's own area gets from its text, stable across runs. */
export function areaHue(label: string): number {
  return [...label].reduce((total, character) => (total * 31 + character.charCodeAt(0)) % 360, 7);
}

export const isCommonArea = (area: AreaView): boolean => area.id !== "";

const AGO_UNITS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000]
];

/** "2 hours ago", "yesterday"; a minute at the least. */
export function agoText({ time, now, locale }: { time: number; now: number; locale?: string }): string {
  const elapsed = Math.max(0, now - time);
  const [unit, size] = AGO_UNITS.find(([, length]) => elapsed >= length) ?? ["minute", 60_000];
  return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-Math.floor(elapsed / size), unit);
}

const WALKTHROUGH_FENCE = "```walkthrough";

export interface StreamingSplit {
  readonly prose: string;
  readonly stepsSoFar: number | undefined;
}

/** The prose streams as formatted text; the walkthrough JSON never shows raw, only how far it has got. */
export function splitStreaming(text: string): StreamingSplit {
  const fenceAt = text.indexOf(WALKTHROUGH_FENCE);
  if (fenceAt === -1) {
    return {
      prose: text,
      stepsSoFar: undefined
    };
  }

  const stepsSoFar = (text.slice(fenceAt).match(/"startLine"/g) ?? []).length;
  return {
    prose: text.slice(0, fenceAt),
    stepsSoFar
  };
}

export function streamingNote(stepsSoFar: number): string {
  if (stepsSoFar === 0) {
    return "Writing the walkthrough";
  }

  return `Writing the walkthrough: ${stepsSoFar} ${stepsSoFar === 1 ? "step" : "steps"} so far`;
}

/** Enter sends; Shift+Enter (and an IME composition) does not. */
export const isSendKey = (event: { key: string; shiftKey: boolean; isComposing: boolean }): boolean =>
  event.key === "Enter" && !event.shiftKey && !event.isComposing;
