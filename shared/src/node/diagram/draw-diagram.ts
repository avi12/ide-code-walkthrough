import type { DiagramPalette } from "./palette.ts";
import { runRendererProcess } from "./renderer-process.ts";
import type { RunRenderer } from "./renderer-process.ts";

export const DiagramDrawingKind = {
  SVG: "svg",
  SOURCE: "source"
} as const;

/**
 * What a step's diagram becomes: the vector picture, or, for a diagram the renderer cannot draw (an unsupported
 * kind, a syntax error, no binary), its source and why, for a host to show as plain text.
 */
export type DiagramDrawing =
  | {
      readonly kind: typeof DiagramDrawingKind.SVG;
      readonly svg: string;
    }
  | {
      readonly kind: typeof DiagramDrawingKind.SOURCE;
      readonly source: string;
      readonly reason: string;
    };

/** What `drawDiagram` takes. `run` is the renderer process, replaced by a fake under test. */
export interface DrawDiagramRequest {
  readonly source: string;
  readonly palette: DiagramPalette;
  /** The absolute path of the `mermaid-svg` binary the host ships. */
  readonly binary: string;
  readonly run?: RunRenderer;
}

function reasonOf(error: unknown) {
  return (error instanceof Error ? error.message : String(error)) satisfies string;
}

function sourceDrawing({ source, reason }: { source: string; reason: string }) {
  return {
    kind: DiagramDrawingKind.SOURCE,
    source,
    reason
  } satisfies DiagramDrawing;
}

/** Draws Mermaid source as SVG in a child process, so the host's own thread is never blocked; never rejects. */
export async function drawDiagram({ source, palette, binary, run = runRendererProcess }: DrawDiagramRequest) {
  if (source.trim() === "") {
    return sourceDrawing({
      source,
      reason: "the diagram is empty"
    });
  }

  try {
    const svg = await run({
      binary,
      request: JSON.stringify({
        source,
        palette
      })
    });
    if (!svg.trimStart().startsWith("<svg")) {
      return sourceDrawing({
        source,
        reason: "the renderer wrote no picture"
      });
    }

    return {
      kind: DiagramDrawingKind.SVG,
      svg
    } satisfies DiagramDrawing;
  } catch (error) {
    return sourceDrawing({
      source,
      reason: reasonOf(error)
    });
  }
}
