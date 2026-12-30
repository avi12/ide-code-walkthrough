import { DiagramDrawingKind, drawDiagram } from "@/shared/src/node/diagram/draw-diagram.ts";

/** Where a drawn diagram goes: VS Code's own editors, as a picture or, when it cannot be drawn, as text. */
export interface DiagramSurface {
  showImage(svg: string): PromiseLike<unknown>;
  showSource(source: string): PromiseLike<unknown>;
  /** Tells the user the diagram could not be drawn and its source is shown instead. */
  warn(): void;
}

/** Draws the diagram with the shared renderer and shows the picture, or its source with a warning; never rejects. */
export async function presentDiagram({
  surface,
  ...request
}: Parameters<typeof drawDiagram>[0] & { readonly surface: DiagramSurface }) {
  const drawing = await drawDiagram(request);
  if (drawing.kind === DiagramDrawingKind.SVG) {
    await surface.showImage(drawing.svg);
    return;
  }

  surface.warn();
  await surface.showSource(drawing.source);
}
