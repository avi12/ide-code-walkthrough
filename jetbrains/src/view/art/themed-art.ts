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

/** What a button with a word on it does, where the IDE's own icon for it is a bare gray sign. */
export const ACTION_ICONS = {
  CANCEL: themedIcon({
    name: "action-cancel",
    draw: ({ red, fill }) =>
      `<circle cx="8" cy="8" r="6" fill="${fill}"/><path d="M5.9 5.9l4.2 4.2M10.1 5.9l-4.2 4.2" stroke="${red}"/>`
  }),
  INSTALL: themedIcon({
    name: "action-install",
    draw: ({ blue, fill }) =>
      `<path d="M2.5 9.5v3a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3h-3l-1 1.5h-3l-1-1.5z" fill="${fill}"/>` +
      `<path d="M8 1.5v6M5.5 5.2 8 7.7l2.5-2.5" stroke="${blue}"/>`
  }),
  REMOVE: themedIcon({
    name: "action-remove",
    draw: ({ red, fill }) =>
      `<path d="M3.5 4.5l.7 8.1a1 1 0 0 0 1 .9h5.6a1 1 0 0 0 1-.9l.7-8.1" fill="${fill}"/>` +
      '<path d="M2.5 4.5h11M6 4.5v-1a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1"/>' +
      `<path d="M6.7 7.2l.2 3.6M9.3 7.2l-.2 3.6" stroke="${red}"/>`
  }),
  SAVE: themedIcon({
    name: "action-save",
    draw: ({ blue, fill }) =>
      `<path d="M2.5 3.5a1 1 0 0 1 1-1h7.6l2.4 2.4v7.6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" fill="${fill}"/>` +
      `<path d="M5.5 2.5v3h4v-3M5 13.5v-4h6v4" stroke="${blue}"/>`
  }),
  VERIFY: themedIcon({
    name: "action-verify",
    draw: ({ green, fill }) =>
      `<path d="M8 1.7l5.2 1.8v4c0 3.2-2.1 5.6-5.2 6.8-3.1-1.2-5.2-3.6-5.2-6.8v-4z" fill="${fill}"/>` +
      `<path d="M5.6 7.9l1.8 1.8 3.1-3.4" stroke="${green}"/>`
  }),
  CONNECT: themedIcon({
    name: "action-connect",
    draw: ({ blue, fill }) =>
      `<path d="M4.5 5.5h7v2.3a3.5 3.5 0 0 1-7 0z" fill="${fill}"/><path d="M6.2 5.5V2.3M9.8 5.5V2.3"/>` +
      `<path d="M8 11.3v3.2" stroke="${blue}"/>`
  }),
  CONFIGURE: themedIcon({
    name: "action-configure",
    draw: ({ blue, fill }) =>
      `<path d="M2 4.5h12M2 11.5h12"/><circle cx="10.3" cy="4.5" r="1.8" fill="${fill}" stroke="${blue}"/>` +
      `<circle cx="5.7" cy="11.5" r="1.8" fill="${fill}" stroke="${blue}"/>`
  }),
  COLLAPSE: themedIcon({
    name: "action-collapse",
    draw: ({ blue }) => `<path d="M4 10l4-4 4 4" stroke="${blue}"/>`
  })
} as const;

/** The file to name for an icon; the IDE finds the one for a dark theme beside it. */
export function themedIconFile({ name }: ThemedIcon) {
  return `${name}.svg`;
}

/** Every icon here and of the audio outputs as the files the IDE reads, for the build to write. */
export function themedArt() {
  return [ACCOUNT_ICONS, ACTION_ICONS, OUTPUT_ICONS]
    .flatMap(icons => Object.values<ThemedIcon>(icons))
    .flatMap(icon => [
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
