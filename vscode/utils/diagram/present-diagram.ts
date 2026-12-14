import { DiagramDrawingKind, drawDiagram } from "@/shared/src/node/diagram/draw-diagram.ts";
import type { DiagramPalette } from "@/shared/src/node/diagram/palette.ts";
import type { RunRenderer } from "@/shared/src/node/diagram/renderer-process.ts";

/** Where a drawn diagram goes: VS Code's own editors, as a picture or, when it cannot be drawn, as text. */
export interface DiagramSurface {
  showImage(svg: string): PromiseLike<unknown>;
  showSource(source: string): PromiseLike<unknown>;
  /** Tells the user the diagram could not be drawn and its source is shown instead. */
  warn(): void;
}

/** What `presentDiagram` takes; `run` is the renderer process, replaced by a fake under test. */
export interface PresentDiagramRequest {
  readonly source: string;
  readonly palette: DiagramPalette;
  readonly binary: string;
  readonly surface: DiagramSurface;
  readonly run?: RunRenderer;
}

/** Draws the diagram with the shared renderer and shows the picture, or its source with a warning; never rejects. */
export async function presentDiagram({ source, palette, binary, surface, run }: PresentDiagramRequest) {
  const drawing = await drawDiagram({
    source,
    palette,
    binary,
    ...(run === undefined ? {} : { run })
  });
  if (drawing.kind === DiagramDrawingKind.SVG) {
    await surface.showImage(drawing.svg);
    return;
  }

  surface.warn();
  await surface.showSource(drawing.source);
}
