import type { ThemeColors } from "intellij-svelte/ide";

import { DiagramLook, FIXED_PALETTES, opaqueColor } from "@/shared/src/node/diagram/palette.ts";
import type { DiagramPalette } from "@/shared/src/node/diagram/palette.ts";

/** The colours of the IDE that a diagram is drawn from. */
type DiagramColors = Pick<
  ThemeColors,
  "background" | "foreground" | "selection" | "accent" | "lineNumber" | "gutterBackground"
>;

/** The IDE's colours as the diagram's: the editor's ground and text, the selection for nodes, the accent for outlines. */
export function paletteFromTheme(colors: DiagramColors) {
  const fallback = FIXED_PALETTES[DiagramLook.DARK];
  return {
    background: opaqueColor({
      color: colors.background,
      fallback: fallback.background
    }),
    text: opaqueColor({
      color: colors.foreground,
      fallback: fallback.text
    }),
    node: opaqueColor({
      color: colors.selection,
      fallback: fallback.node
    }),
    border: opaqueColor({
      color: colors.accent,
      fallback: fallback.border
    }),
    line: opaqueColor({
      color: colors.lineNumber,
      fallback: fallback.line
    }),
    secondary: opaqueColor({
      color: colors.gutterBackground,
      fallback: fallback.secondary
    }),
    note: opaqueColor({
      color: colors.gutterBackground,
      fallback: fallback.note
    })
  } satisfies DiagramPalette;
}
