// A model's picture as the files the IDE draws: the downloaded logo (or the placeholder), with the badge of an API
// agent in its corner. The IDE takes a path, and picks the `_dark` sibling in a dark theme. A logo is an untrusted
// SVG: nothing here reads it as more than text, and only the IDE's own SVG loader draws it.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { AgentBadge } from "@ide-code-walkthrough/shared/protocol";

const ICON_SIZE = 16;
/** What the drawing shrinks to, to leave the badge its corner. */
const BADGED_SIZE = 12;
const STROKE_WIDTH = 1.3;
/** The IDE draws a file as it is, so the color a logo leaves to its page is the theme's icon grey. */
const THEME_VARIANTS = [
  {
    suffix: "",
    color: "#6c707e"
  },
  {
    suffix: "_dark",
    color: "#ced0d6"
  }
] as const;
const PLACEHOLDER_PATH = "M8 2l5.2 3v6L8 14l-5.2-3V5z";
/** Drawn in the lower right quarter: a key (paid, sends code out) or a house (runs here). */
const BADGE_SHAPES: Readonly<Record<AgentBadge, string>> = {
  [AgentBadge.KEY]: '<circle cx="10.4" cy="11.6" r="1.5"/><path d="M11.5 12.7l3 3M13.4 14.6l1.2-1.2"/>',
  [AgentBadge.LOCAL]: '<path d="M9 12.6l3-2.8 3 2.8M10 12v3.2h4V12"/>'
};
const ROOT_TAG = /<svg\b[^>]*>/i;
const SIZE_ATTRIBUTES = /\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi;
const FILL_ATTRIBUTE = /\sfill\s*=/i;
const VIEW_BOX_ATTRIBUTE = /\sviewBox\s*=/i;
const DIMENSION = /\s(width|height)\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/gi;

export interface ModelArt {
  /** The logo as a data URL; the placeholder is drawn without one. */
  readonly logo?: string | undefined;
  readonly badge?: AgentBadge | undefined;
}

function stroked({ color, body }: { color: string; body: string }) {
  return (
    `<g fill="none" stroke="${color}" stroke-width="${STROKE_WIDTH}" stroke-linecap="round" ` +
    `stroke-linejoin="round">${body}</g>`
  );
}

function svgOf({ size, body }: { size: number; body: string }) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" ` +
    `viewBox="0 0 ${ICON_SIZE} ${ICON_SIZE}">${body}</svg>`
  );
}

/** The root tag at `size`, still showing the whole drawing, filled with `color` where it names no fill. */
function sizedRoot({ tag, size, color }: { tag: string; size: number; color: string }) {
  const sizes = Object.fromEntries([...tag.matchAll(DIMENSION)].map(([, name = "", value]) => [name, value]));
  const hasOwnBox = VIEW_BOX_ATTRIBUTE.test(tag) || !sizes["width"] || !sizes["height"];
  const attributes = [
    `width="${size}"`,
    `height="${size}"`,
    hasOwnBox ? "" : `viewBox="0 0 ${sizes["width"]} ${sizes["height"]}"`,
    FILL_ATTRIBUTE.test(tag) ? "" : `fill="${color}"`
  ].filter(Boolean);
  return tag.replace(SIZE_ATTRIBUTES, "").replace(/^<svg/i, `<svg ${attributes.join(" ")}`);
}

/** The logo from its root tag on, which is what can be nested, at `size` and in `color`. */
function themedLogo({ logo, size, color }: { logo: string; size: number; color: string }) {
  const svg = Buffer.from(logo.slice(logo.indexOf(",") + 1), "base64").toString("utf8");
  const start = Math.max(svg.search(ROOT_TAG), 0);
  return svg
    .slice(start)
    .replace(ROOT_TAG, tag =>
      sizedRoot({
        tag,
        size,
        color
      })
    )
    .replaceAll(/currentColor/gi, color);
}

/** A model's picture in one theme's color. */
export function modelSvg({ logo, badge, color }: ModelArt & { color: string }) {
  const size = badge === undefined ? ICON_SIZE : BADGED_SIZE;
  const drawing =
    logo === undefined
      ? svgOf({
          size,
          body: stroked({
            color,
            body: `<path d="${PLACEHOLDER_PATH}"/>`
          })
        })
      : themedLogo({
          logo,
          size,
          color
        });
  if (badge === undefined) {
    return drawing;
  }

  return svgOf({
    size: ICON_SIZE,
    body:
      drawing +
      stroked({
        color,
        body: BADGE_SHAPES[badge]
      })
  });
}

/** Writes each picture once into `folder` and answers the path of its light file. */
export function createModelFiles(folder: string) {
  const written = new Map<string, string>();

  return function modelFile({ logo, badge }: ModelArt) {
    const key = `${badge ?? ""}|${logo ?? ""}`;
    const known = written.get(key);
    if (known !== undefined) {
      return known;
    }

    const name = createHash("sha256").update(key).digest("hex");
    mkdirSync(folder, { recursive: true });
    for (const { suffix, color } of THEME_VARIANTS) {
      const content = modelSvg({
        logo,
        badge,
        color
      });
      writeFileSync(path.join(folder, `${name}${suffix}.svg`), content);
    }

    const file = path.join(folder, `${name}.svg`);
    written.set(key, file);
    return file;
  };
}
