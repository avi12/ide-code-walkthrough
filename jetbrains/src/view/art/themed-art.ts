import { OutputKind } from "@ide-code-walkthrough/shared";

// The Settings page's own icons, drawn as the IDE's: a thin gray outline with one part in color, and a file for each kind
// of theme, which the IDE picks by its name.

const THEMES = [
  {
    suffix: "",
    outline: "#6C707E",
    fill: "#EBECF0",
    blue: "#3574F0",
    red: "#DB3B4B"
  },
  {
    suffix: "_dark",
    outline: "#CED0D6",
    fill: "#43454A",
    blue: "#548AF7",
    red: "#DB5C5C"
  }
] as const;
type Theme = (typeof THEMES)[number];

function themed({ name, draw }: { name: string; draw: (theme: Theme) => string }) {
  return {
    /** The one to name; the IDE finds the dark one beside it. */
    file: `${name}.svg`,
    art: THEMES.map(theme => ({
      file: `${name}${theme.suffix}.svg`,
      content:
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none" ' +
        `stroke="${theme.outline}" stroke-linecap="round" stroke-linejoin="round">${draw(theme)}</svg>`
    }))
  };
}

/** What can be done with an account: through a door, out of it, or one person for another. */
export const ACCOUNT_ICONS = {
  SIGN_IN: themed({
    name: "account-sign-in",
    draw: ({ blue, fill }) =>
      `<path d="M6.5 5V3.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V11" fill="${fill}"/>` +
      `<path d="M2 8h8M7.5 5.5 10 8l-2.5 2.5" stroke="${blue}"/>`
  }),
  SIGN_OUT: themed({
    name: "account-sign-out",
    draw: ({ red, fill }) =>
      `<path d="M9.5 5V3.5a1 1 0 0 0-1-1h-5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1V11" fill="${fill}"/>` +
      `<path d="M6 8h8M11.5 5.5 14 8l-2.5 2.5" stroke="${red}"/>`
  }),
  SWITCH: themed({
    name: "account-switch",
    draw: ({ blue, fill }) =>
      `<circle cx="6" cy="4.5" r="2.5" fill="${fill}"/>` +
      `<path d="M7.5 13.5h-5a1 1 0 0 1-1-1.1C1.8 10.4 3.2 9 6 9c.6 0 1.1.1 1.5.2" fill="${fill}"/>` +
      `<path d="M9.5 10.5h5L12.7 8.7M14.5 13.5h-5l1.8 1.8" stroke="${blue}"/>`
  })
} as const;

/** What a voice can be heard on. */
export const OUTPUT_ICONS = {
  [OutputKind.SPEAKERS]: themed({
    name: "output-speakers",
    draw: ({ blue, fill }) =>
      `<path d="M8 3v10L4.8 10.5H2.5a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h2.3z" fill="${fill}"/>` +
      `<path d="M10.5 6a2.8 2.8 0 0 1 0 4M12.5 4a5.6 5.6 0 0 1 0 8" stroke="${blue}"/>`
  }),
  [OutputKind.HEADPHONES]: themed({
    name: "output-headphones",
    draw: ({ blue, fill }) =>
      '<path d="M2.5 9.5V8a5.5 5.5 0 0 1 11 0v1.5"/>' +
      `<path d="M1.5 9.5h2a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1zM14.5 9.5h-2a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1z" fill="${fill}" stroke="${blue}"/>`
  }),
  [OutputKind.DISPLAY]: themed({
    name: "output-display",
    draw: ({ blue, fill }) =>
      `<rect x="1.5" y="2.5" width="13" height="8.5" rx="1" fill="${fill}"/><path d="M8 11v2.5M5 13.5h6"/>` +
      `<path d="M5.5 6v1.5M8 5v3.5M10.5 6v1.5" stroke="${blue}"/>`
  })
} as const satisfies Record<OutputKind, unknown>;

/** Every one of them, for the build to write. */
export function themedArt() {
  return [...Object.values(ACCOUNT_ICONS), ...Object.values(OUTPUT_ICONS)].flatMap(({ art }) => art);
}
