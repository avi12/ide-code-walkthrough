import { createHash } from "node:crypto";

import { translate } from "@ide-code-walkthrough/shared/i18n";
import * as vscode from "vscode";

import { DiagramLook, FIXED_PALETTES } from "@/shared/src/node/diagram/palette.ts";
import { rendererFileName } from "@/shared/src/node/diagram/renderer-process.ts";
import { presentDiagram } from "@/vscode/utils/diagram/present-diagram.ts";
import type { DiagramSurface } from "@/vscode/utils/diagram/present-diagram.ts";
import { BUNDLED_NATIVE_PATH, VsCodeCommand } from "@/vscode/utils/ids.ts";

/** The scheme of the read-only documents that hold the source of a diagram that could not be drawn. */
const SOURCE_SCHEME = "code-walkthrough-diagram";
/** The built-in image preview's custom editor; SVG opens as text by default, so the picture asks for it by name. */
const IMAGE_PREVIEW = "imagePreview.previewEditor";
const NAME_LENGTH = 12;

function digest(text: string) {
  return createHash("sha256").update(text).digest("hex").slice(0, NAME_LENGTH);
}

function lookOf(kind: vscode.ColorThemeKind) {
  const isLight = kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight;
  return (isLight ? DiagramLook.LIGHT : DiagramLook.DARK) satisfies DiagramLook;
}

/** Serves the diagram sources as read-only text documents: VS Code asks for the text of a `SOURCE_SCHEME` URI. */
function createDiagramSources() {
  const sources = new Map<string, string>();
  return {
    provideTextDocumentContent: (uri: vscode.Uri) => sources.get(uri.toString()) ?? "",
    remember(source: string) {
      const uri = vscode.Uri.parse(`${SOURCE_SCHEME}:/diagram-${digest(source)}.mmd`);
      sources.set(uri.toString(), source);
      return uri;
    }
  } satisfies vscode.TextDocumentContentProvider & { remember: unknown };
}

/** The diagram as VS Code's own editors show it: the SVG in the built-in image preview, else the source as text. */
function vscodeSurface(context: vscode.ExtensionContext) {
  let sources: ReturnType<typeof createDiagramSources> | undefined;
  return {
    async showImage(svg) {
      const folder = vscode.Uri.joinPath(context.globalStorageUri, "diagrams");
      await vscode.workspace.fs.createDirectory(folder);
      const file = vscode.Uri.joinPath(folder, `diagram-${digest(svg)}.svg`);
      await vscode.workspace.fs.writeFile(file, Buffer.from(svg, "utf8"));
      await vscode.commands.executeCommand(VsCodeCommand.OPEN_WITH, file, IMAGE_PREVIEW, {
        viewColumn: vscode.ViewColumn.Beside,
        preview: true
      });
    },
    async showSource(source) {
      if (sources === undefined) {
        sources = createDiagramSources();
        context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(SOURCE_SCHEME, sources));
      }

      const document = await vscode.workspace.openTextDocument(sources.remember(source));
      await vscode.window.showTextDocument(document, {
        viewColumn: vscode.ViewColumn.Beside,
        preview: true
      });
    },
    warn() {
      void vscode.window.showWarningMessage(translate("diagram_failed"));
    }
  } satisfies DiagramSurface;
}

/** Opens a step's diagram beside the editor: drawn by the shipped renderer (`assets/native/`) in the theme's look. */
export function createDiagramOpener(context: vscode.ExtensionContext) {
  const surface = vscodeSurface(context);
  const binary = vscode.Uri.joinPath(context.extensionUri, ...BUNDLED_NATIVE_PATH, rendererFileName(process.platform));
  return (source: string) =>
    presentDiagram({
      source,
      surface,
      binary: binary.fsPath,
      palette: FIXED_PALETTES[lookOf(vscode.window.activeColorTheme.kind)]
    });
}
