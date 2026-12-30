// A model's picture as the files the IDE draws: the downloaded logo (or the placeholder), with the badge of an API
// agent in its corner. The IDE takes a path, and picks the `_dark` sibling in a dark theme. A logo is an untrusted
// SVG: nothing here reads it as more than text, and only the IDE's own SVG loader draws it.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import { themedLogo } from "@ide-code-walkthrough/shared/node";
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

interface ModelArt {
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

/** Writes a file that is named by its content: whole and only once, because the IDE may be drawing it already. */
function writeOnce({ file, text }: { file: string; text: string }) {
  if (existsSync(file)) {
    return;
  }

  const draft = `${file}.${process.pid}`;
  writeFileSync(draft, text);
  renameSync(draft, file);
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

    const drawings = THEME_VARIANTS.map(({ suffix, color }) => ({
      suffix,
      text: modelSvg({
        logo,
        badge,
        color
      })
    }));
    const name = createHash("sha256")
      .update(drawings.map(({ text }) => text).join(""))
      .digest("hex");
    mkdirSync(folder, { recursive: true });
    for (const { suffix, text } of drawings) {
      writeOnce({
        file: path.join(folder, `${name}${suffix}.svg`),
        text
      });
    }

    const file = path.join(folder, `${name}.svg`);
    written.set(key, file);
    return file;
  };
}

/** What `createModelFiles` answers: the path of a picture, which is written when it is first asked for. */
export type ModelFile = ReturnType<typeof createModelFiles>;
