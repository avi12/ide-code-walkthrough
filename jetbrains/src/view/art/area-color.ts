import { areaHue } from "@ide-code-walkthrough/shared/page/text.ts";

/** Turns the web chip's hue so neighbouring areas land apart */
const HUE_SHIFT_DEGREES = 210;
const HUE_DEGREES = 360;
/** How far an area's text leaves the theme's own text toward its hue: enough to tell areas apart, never loud */
const CHROMA = 0.11;

/**
 * An area's own color, built from the IDE theme's text color: the same lightness (so it reads as well as any text in
 * either theme), a soft chroma and the area's hue. Without the theme yet, the text keeps the theme's own color.
 */
export function areaColor({ label, foreground }: { label: string; foreground: string | undefined }) {
  if (foreground === undefined) {
    return "currentcolor";
  }

  const hue = (areaHue(label) + HUE_SHIFT_DEGREES) % HUE_DEGREES;
  return `oklch(from ${foreground} l ${CHROMA} ${hue})`;
}
