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

/** Every one of them, for the build to write. */
export function themedArt() {
  return Object.values(ACCOUNT_ICONS).flatMap(({ art }) => art);
}
