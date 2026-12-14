// How many editor lines the step card's inset takes: what the card's page measured of itself, in the editor's own
// lines. An inset's height is fixed once it is made, so a card of another height gets a new inset.
import * as vscode from "vscode";

const LINES = {
  /** Until the page has measured itself. */
  FIRST: 12,
  MINIMUM: 4,
  /** A card taller than this scrolls inside. */
  MAXIMUM: 40
} as const;
/** What VS Code makes of `editor.lineHeight`: 0 follows the font size, a small number multiplies it. */
const LINE_HEIGHT = {
  AUTOMATIC_RATIO: 1.35,
  SMALLEST_IN_PIXELS: 8
} as const;
const DEFAULT_FONT_SIZE = 14;

export const FIRST_INSET_LINES: number = LINES.FIRST;

function editorLineHeight(uri: vscode.Uri) {
  const config = vscode.workspace.getConfiguration("editor", uri);
  const lineHeight = config.get("lineHeight", 0);
  const fontSize = config.get("fontSize", DEFAULT_FONT_SIZE);
  if (lineHeight <= 0) {
    return Math.round(fontSize * LINE_HEIGHT.AUTOMATIC_RATIO);
  }

  return lineHeight < LINE_HEIGHT.SMALLEST_IN_PIXELS ? Math.round(fontSize * lineHeight) : lineHeight;
}

/** The lines that hold `pixels` in an editor of the file at `uri`. */
export function insetLines({ pixels, uri }: { pixels: number; uri: vscode.Uri }) {
  const lines = Math.ceil(pixels / editorLineHeight(uri));
  return Math.min(LINES.MAXIMUM, Math.max(LINES.MINIMUM, lines));
}
