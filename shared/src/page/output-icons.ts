import { OutputKind } from "@/shared/src/narration/speech/output-kind.ts";
import { type ThemedIcon, themedIcon } from "@/shared/src/page/themed-icon.ts";

/** What sound can be heard on. */
export const OUTPUT_ICONS = {
  [OutputKind.SPEAKERS]: themedIcon({
    name: "output-speakers",
    draw: ({ blue, fill }) =>
      `<path d="M8 3v10L4.8 10.5H2.5a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h2.3z" fill="${fill}"/>` +
      `<path d="M10.5 6a2.8 2.8 0 0 1 0 4M12.5 4a5.6 5.6 0 0 1 0 8" stroke="${blue}"/>`
  }),
  [OutputKind.HEADPHONES]: themedIcon({
    name: "output-headphones",
    draw: ({ blue, fill }) =>
      '<path d="M2.5 9.5V8a5.5 5.5 0 0 1 11 0v1.5"/>' +
      '<path d="M1.5 9.5h2a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1zM14.5 9.5h-2a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1' +
      `a1 1 0 0 0 1-1z" fill="${fill}" stroke="${blue}"/>`
  }),
  [OutputKind.DISPLAY]: themedIcon({
    name: "output-display",
    draw: ({ blue, fill }) =>
      `<rect x="1.5" y="2.5" width="13" height="8.5" rx="1" fill="${fill}"/><path d="M8 11v2.5M5 13.5h6"/>` +
      `<path d="M5.5 6v1.5M8 5v3.5M10.5 6v1.5" stroke="${blue}"/>`
  })
} as const satisfies Record<OutputKind, ThemedIcon>;
