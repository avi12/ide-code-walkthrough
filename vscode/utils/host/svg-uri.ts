import * as vscode from "vscode";

/** An SVG as an address VS Code draws an icon from. */
export function svgUri(svg: string) {
  return vscode.Uri.parse(`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`);
}
