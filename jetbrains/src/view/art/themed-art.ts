import { OUTPUT_ICONS } from "@ide-code-walkthrough/shared/page/output-icons.ts";
import { type ThemedIcon, themedIcon } from "@ide-code-walkthrough/shared/page/themed-icon.ts";

/** What can be done with an account: through a door, out of it, or one person for another. */
export const ACCOUNT_ICONS = {
  SIGN_IN: themedIcon({
    name: "account-sign-in",
    draw: ({ blue, fill }) =>
      `<path d="M6.5 5V3.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V11" fill="${fill}"/>` +
      `<path d="M2 8h8M7.5 5.5 10 8l-2.5 2.5" stroke="${blue}"/>`
  }),
  SIGN_OUT: themedIcon({
    name: "account-sign-out",
    draw: ({ red, fill }) =>
      `<path d="M9.5 5V3.5a1 1 0 0 0-1-1h-5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1V11" fill="${fill}"/>` +
      `<path d="M6 8h8M11.5 5.5 14 8l-2.5 2.5" stroke="${red}"/>`
  }),
  SWITCH: themedIcon({
    name: "account-switch",
    draw: ({ blue, fill }) =>
      `<circle cx="6" cy="4.5" r="2.5" fill="${fill}"/>` +
      `<path d="M7.5 13.5h-5a1 1 0 0 1-1-1.1C1.8 10.4 3.2 9 6 9c.6 0 1.1.1 1.5.2" fill="${fill}"/>` +
      `<path d="M9.5 10.5h5L12.7 8.7M14.5 13.5h-5l1.8 1.8" stroke="${blue}"/>`
  })
} as const;

/** The file to name for an icon; the IDE finds the one for a dark theme beside it. */
export function themedIconFile({ name }: ThemedIcon) {
  return `${name}.svg`;
}

/** Every icon of the Settings page as the files the IDE reads, for the build to write. */
export function themedArt() {
  return [...Object.values(ACCOUNT_ICONS), ...Object.values(OUTPUT_ICONS)].flatMap(icon => [
    {
      file: themedIconFile(icon),
      content: icon.light
    },
    {
      file: `${icon.name}_dark.svg`,
      content: icon.dark
    }
  ]);
}
