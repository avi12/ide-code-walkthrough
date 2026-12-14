import { readThemeColors } from "intellij-svelte/ide";

import { paletteFromTheme } from "@/jetbrains/src/diagram/diagram-palette.ts";
import { drawDiagram } from "@/shared/src/node/diagram/draw-diagram.ts";
import type { DiagramDrawing } from "@/shared/src/node/diagram/draw-diagram.ts";

/** Draws a diagram in the IDE's colours of the moment, in a child process; what a step card's diagram asks for. */
export type DiagramDrawer = (source: string) => Promise<DiagramDrawing>;

/** A drawer that reads the theme on every call, so a diagram drawn after a theme change has the new colours. */
export function createDiagramDrawer({ binary }: { binary: string }) {
  return (async source =>
    drawDiagram({
      source,
      binary,
      palette: paletteFromTheme(await readThemeColors())
    })) satisfies DiagramDrawer;
}
