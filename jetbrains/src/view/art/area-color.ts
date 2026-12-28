import { areaHue } from "@ide-code-walkthrough/shared/page/text.ts";

/** Turns the web chip's hue so neighbouring areas land apart */
const HUE_SHIFT_DEGREES = 210;
const HUE_DEGREES = 360;
/** How far an area's text leaves gray toward its hue: enough to tell areas apart, never loud */
const CHROMA = 0.11;
/** Dark enough to read on a light theme, and as light as the IDE's own text on a dark one */
const LIGHTNESS_ON_LIGHT = 0.4;
const LIGHTNESS_ON_DARK = 0.8;

/**
 * An area's own color for both themes at once. The IDE picks the side when it styles the text, so a change of theme
 * needs no reading of its colors and no listener that could miss it.
 */
export function areaColor(label: string) {
  const hue = (areaHue(label) + HUE_SHIFT_DEGREES) % HUE_DEGREES;
  return `light-dark(oklch(${LIGHTNESS_ON_LIGHT} ${CHROMA} ${hue}), oklch(${LIGHTNESS_ON_DARK} ${CHROMA} ${hue}))`;
}
