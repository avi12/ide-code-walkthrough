import { areaHue } from "@ide-code-walkthrough/shared/page/text.ts";

const SATURATION = 0.55;
const SECTOR_DEGREES = 30;
const SECTORS = 12;
const CHANNEL_OFFSETS = [0, 8, 4] as const;
/** Where on the wheel of sectors a channel's ramp starts and ends, as HSL defines it */
const RAMP = {
  START: 3,
  END: 9
} as const;
/** Turns the web chip's hue so neighbouring areas land apart */
const HUE_SHIFT_DEGREES = 210;
const HUE_DEGREES = SECTOR_DEGREES * SECTORS;
/** How bright each theme's text is, whatever its hue (a blue and a green of one HSL lightness are not alike).
    Both give 6.5:1 or better on the tool window and the card, and 4.5:1 on a hovered or selected row. */
const LUMINANCE = {
  LIGHT: 0.09,
  DARK: 0.48
} as const;
/** WCAG relative luminance: the weight of each channel and the sRGB transfer curve */
const LUMINANCE_WEIGHTS = [0.2126, 0.7152, 0.0722] as const;
const LINEAR_BELOW = 0.04045;
const LINEAR_DIVISOR = 12.92;
const GAMMA_OFFSET = 0.055;
const GAMMA = 2.4;
const BISECTIONS = 12;
const CHANNEL_MAX = 255;
const HEX_RADIX = 16;

function channelsOf({ hue, lightness }: { hue: number; lightness: number }) {
  const chroma = SATURATION * Math.min(lightness, 1 - lightness);
  return CHANNEL_OFFSETS.map(offset => {
    const position = (offset + hue / SECTOR_DEGREES) % SECTORS;
    return lightness - chroma * Math.max(-1, Math.min(position - RAMP.START, RAMP.END - position, 1));
  });
}

function linearOf(value: number) {
  return value <= LINEAR_BELOW ? value / LINEAR_DIVISOR : ((value + GAMMA_OFFSET) / (1 + GAMMA_OFFSET)) ** GAMMA;
}

function luminanceOf(channels: readonly number[]) {
  return channels.reduce((total, value, index) => total + linearOf(value) * (LUMINANCE_WEIGHTS[index] ?? 0), 0);
}

function shadeOf({ hue, luminance }: { hue: number; luminance: number }) {
  let darkest = 0;
  let lightest = 1;
  for (let step = 0; step < BISECTIONS; step++) {
    const middle = (darkest + lightest) / 2;
    const isTooDark =
      luminanceOf(
        channelsOf({
          hue,
          lightness: middle
        })
      ) < luminance;
    darkest = isTooDark ? middle : darkest;
    lightest = isTooDark ? lightest : middle;
  }
  const channels = channelsOf({
    hue,
    lightness: darkest
  }).map(value =>
    Math.round(value * CHANNEL_MAX)
      .toString(HEX_RADIX)
      .padStart(2, "0")
  );
  return `#${channels.join("")}`;
}

/** An area's own color, which the IDE's stylesheets read: the web pages' chip hue turned, shaded for each theme. */
export function areaColor(label: string) {
  const hue = (areaHue(label) + HUE_SHIFT_DEGREES) % HUE_DEGREES;
  const light = shadeOf({
    hue,
    luminance: LUMINANCE.LIGHT
  });
  const dark = shadeOf({
    hue,
    luminance: LUMINANCE.DARK
  });
  return `light-dark(${light}, ${dark})`;
}
