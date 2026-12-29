import type { OutputDevice } from "@/shared/src/model.ts";

/** What sort of thing sound is heard on, which its icon shows. */
export const OutputKind = {
  SPEAKERS: "speakers",
  HEADPHONES: "headphones",
  /** A screen or a television, over its own cable. */
  DISPLAY: "display"
} as const;
export type OutputKind = (typeof OutputKind)[keyof typeof OutputKind];

const HEADPHONE_WORDS = /head(?:phone|set)|ear(?:phone|bud|piece)|airpods|\bbuds\b|casque|écouteur|אוזניות/iu;
const DISPLAY_WORDS = /hdmi|display|monitor|\btv\b|nvidia|amd high definition|écran|מסך|טלוויזיה/iu;

/** Systems tell a device by its name alone, so the kind is read out of that; one that says nothing is speakers. */
export function outputKind(device: OutputDevice) {
  if (HEADPHONE_WORDS.test(device)) {
    return OutputKind.HEADPHONES;
  }

  return DISPLAY_WORDS.test(device) ? OutputKind.DISPLAY : OutputKind.SPEAKERS;
}
