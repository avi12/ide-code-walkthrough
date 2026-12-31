// Icons of our own, drawn as an IDE's are: a thin gray outline with one part in color, in a version for each kind of theme.

interface IconTheme {
  readonly outline: string;
  readonly fill: string;
  readonly blue: string;
  readonly red: string;
  readonly green: string;
}

const LIGHT: IconTheme = {
  outline: "#6C707E",
  fill: "#EBECF0",
  blue: "#3574F0",
  red: "#DB3B4B",
  green: "#208A3C"
};
const DARK: IconTheme = {
  outline: "#CED0D6",
  fill: "#43454A",
  blue: "#548AF7",
  red: "#DB5C5C",
  green: "#57965C"
};

/** An icon as the SVG for a light theme and the one for a dark theme. */
export interface ThemedIcon {
  readonly name: string;
  readonly light: string;
  readonly dark: string;
}

/** `draw` gives the shapes on a 16 by 16 canvas; what it colors nothing on is an outline. */
export function themedIcon({ name, draw }: { name: string; draw: (theme: IconTheme) => string }) {
  function svg(theme: IconTheme) {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none" ' +
      `stroke="${theme.outline}" stroke-linecap="round" stroke-linejoin="round">${draw(theme)}</svg>`
    );
  }

  return {
    name,
    light: svg(LIGHT),
    dark: svg(DARK)
  } satisfies ThemedIcon;
}
