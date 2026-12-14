import { DiagramLook, FIXED_PALETTES, opaqueColor } from "@/shared/src/node/diagram/palette.ts";
import type { DiagramPalette } from "@/shared/src/node/diagram/palette.ts";

/** The colours of the IDE under the keys `readThemeColors` answers with; the ones a diagram is drawn from. */
export interface ThemeColors {
  readonly background: string;
  readonly foreground: string;
  readonly selection: string;
  readonly accent: string;
  readonly lineNumber: string;
  readonly gutterBackground: string;
}

/** The IDE's colours as the diagram's: the editor's ground and text, the selection for nodes, the accent for outlines. */
export function paletteFromTheme(colors: ThemeColors) {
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
