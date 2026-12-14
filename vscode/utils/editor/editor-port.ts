import { LineMark } from "@ide-code-walkthrough/shared/editor";
import type { CardPlace, EditorCard, EditorFile, EditorPort, LineSpan } from "@ide-code-walkthrough/shared/editor";
import * as vscode from "vscode";

import type { StepCard } from "@/vscode/utils/card/step-card.ts";

/** Where the step's card goes: below the lines it is about. */
export type StepCardPort = Pick<StepCard, "place" | "close">;

/** A file open in an editor. */
export interface VsCodeFile extends EditorFile {
  readonly document: vscode.TextDocument;
  readonly editor: vscode.TextEditor;
}

function toRange({ lines, document }: { lines: LineSpan; document: vscode.TextDocument }) {
  return new vscode.Range(lines.startLine, 0, lines.endLine, document.lineAt(lines.endLine).text.length);
}

/** The step presenter's editor, answered by VS Code. */
export function vscodeEditorPort({ root, card }: { root: vscode.Uri; card: StepCardPort }) {
  const decorations: Record<LineMark, vscode.TextEditorDecorationType> = {
    [LineMark.STEP]: vscode.window.createTextEditorDecorationType({
      isWholeLine: true,
      backgroundColor: new vscode.ThemeColor("editor.rangeHighlightBackground"),
      overviewRulerColor: new vscode.ThemeColor("editorOverviewRuler.rangeHighlightForeground"),
      overviewRulerLane: vscode.OverviewRulerLane.Center
    }),
    [LineMark.FOCUS]: vscode.window.createTextEditorDecorationType({
      isWholeLine: true,
      backgroundColor: new vscode.ThemeColor("editor.findMatchHighlightBackground"),
      border: "1px solid",
      borderColor: new vscode.ThemeColor("editor.findMatchHighlightBorder"),
      overviewRulerColor: new vscode.ThemeColor("editorOverviewRuler.findMatchForeground"),
      overviewRulerLane: vscode.OverviewRulerLane.Right
    })
  };

  function place({ file, lines }: CardPlace<VsCodeFile>) {
    card.place({
      uri: file.document.uri,
      range: toRange({
        lines,
        document: file.document
      })
    });
    return Promise.resolve();
  }

  return {
    isShowingStepsWhileOff: true,
    // The file opens beside the focus of the user's work
    async openFile(file) {
      // The card leaves the last step's lines while the next ones are being opened
      card.place(undefined);
      const document: vscode.TextDocument = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, file));
      const editor: vscode.TextEditor = await vscode.window.showTextDocument(document, {
        viewColumn: vscode.ViewColumn.One,
        preserveFocus: true,
        preview: true
      });
      return {
        document,
        editor,
        lineCount: document.lineCount
      };
    },
    showFile({ file, lines, isLit }) {
      if (!isLit) {
        file.editor.revealRange(
          toRange({
            lines,
            document: file.document
          }),
          vscode.TextEditorRevealType.InCenterIfOutsideViewport
        );
      }

      return Promise.resolve();
    },
    highlight({ file, lines, mark }) {
      file.editor.setDecorations(decorations[mark], [
        toRange({
          lines,
          document: file.document
        })
      ]);
      return Promise.resolve({
        remove() {
          file.editor.setDecorations(decorations[mark], []);
          return Promise.resolve();
        }
      });
    },
    async mountCard(first) {
      await place(first);
      return {
        moveTo: place,
        // There is one card, which the later step places for itself
        dispose: () => Promise.resolve()
      } satisfies EditorCard<VsCodeFile>;
    },
    closeCard() {
      card.close();
      return Promise.resolve();
    },
    scrollToTop({ file, line }) {
      file.editor.revealRange(
        toRange({
          lines: {
            startLine: line,
            endLine: line
          },
          document: file.document
        }),
        vscode.TextEditorRevealType.AtTop
      );
      return Promise.resolve();
    },
    warn(message) {
      void vscode.window.showWarningMessage(message);
    },
    dispose() {
      decorations[LineMark.STEP].dispose();
      decorations[LineMark.FOCUS].dispose();
    }
  } satisfies EditorPort<VsCodeFile>;
}
