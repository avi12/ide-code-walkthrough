import { BAR_HEIGHTS, EFFORT_BARS, effortBars } from "@ide-code-walkthrough/shared/page/effort-icons.ts";

// The effort pictures of the shared table as SVG files, which is what the IDE's menus draw.
import { Effort } from "@/shared/src/agent-contract.ts";

// The IDE draws a file as it is, so the theme colors of the web pages become mid tones that read on both themes
const DEFAULT_EFFORT_COLOR = "#808080";
const DEFAULT_EFFORT_NAME = "default";
const UNLIT_BAR_OPACITY = 0.25;

const EFFORT_COLORS: Readonly<Record<string, string>> = {
  "": DEFAULT_EFFORT_COLOR,
  [Effort.LOW]: "#3fa34d",
  [Effort.MEDIUM]: "#3b82d6",
  [Effort.HIGH]: "#c79a00",
  [Effort.XHIGH]: "#e07020",
  [Effort.MAX]: "#d64545"
};

export const ICON_FOLDER = "icons";

function svg({ color, body }: { color: string; body: string }) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none" ' +
    `stroke="${color}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
  );
}

/** The file name of an effort's picture; an unknown effort gets the default one. */
export function effortIconFile(id: string) {
  return `effort-${id in EFFORT_BARS ? id || DEFAULT_EFFORT_NAME : DEFAULT_EFFORT_NAME}.svg`;
}

/** Every effort picture, for the build to write. */
export function effortArt() {
  return Object.keys(EFFORT_BARS).map(id => {
    const color = EFFORT_COLORS[id] ?? DEFAULT_EFFORT_COLOR;
    const bars = BAR_HEIGHTS.map((height, index) => {
      const opacity = index < effortBars(id) ? 1 : UNLIT_BAR_OPACITY;
      const x = 1.5 + index * 3;
      return `<rect x="${x}" y="${14 - height}" width="2" height="${height}" fill="${color}" stroke="none" opacity="${opacity}"/>`;
    });
    return {
      file: effortIconFile(id),
      content: svg({
        color,
        body: bars.join("")
      })
    };
  });
}

// The IDE's own icons are grey or green, which is lost on the blue of a default button in either theme
export const ON_PRIMARY_COLOR = "#ffffff";

/** The icons of the default (blue) buttons that are VS Code's own, so both IDEs show the same picture. */
export const CODICONS = {
  SEND: {
    file: "primary-codicon-send.svg",
    codicon: "send"
  },
  EDIT: {
    file: "primary-codicon-edit.svg",
    codicon: "edit"
  }
} as const;

function onPrimary({ name, body }: { name: string; body: string }) {
  return {
    file: `primary-${name}.svg`,
    content: svg({
      color: ON_PRIMARY_COLOR,
      body
    })
  };
}

/** The solid play and pause of the default button, as VS Code's step card draws them. */
export const PRIMARY_ICONS = {
  PLAY: onPrimary({
    name: "play",
    body: `<path d="M4.5 3v10l8.5-5z" fill="${ON_PRIMARY_COLOR}"/>`
  }),
  PAUSE: onPrimary({
    name: "pause",
    body: '<path d="M5.5 3.5v9M10.5 3.5v9" stroke-width="2.4"/>'
  })
} as const;
