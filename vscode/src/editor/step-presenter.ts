import * as vscode from "vscode";
import type { WalkthroughStep } from "@ide-code-walkthrough/shared";
import { focusLines, spanOf } from "./line-math.ts";
import type { LineSpan } from "./line-math.ts";

const toRange = (span: LineSpan, document: vscode.TextDocument): vscode.Range =>
  new vscode.Range(span.startLine, 0, span.endLine, document.lineAt(span.endLine).text.length);

/**
 * Shows the walkthrough's current step in the editor: opens the file at the step, reveals its lines, lights them,
 * and, while narration plays, lights the lines of the sentence being spoken on top.
 */
export class StepPresenter implements vscode.Disposable {
  readonly #root: vscode.Uri;
  readonly #stepDecoration = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: new vscode.ThemeColor("editor.rangeHighlightBackground"),
    overviewRulerColor: new vscode.ThemeColor("editorOverviewRuler.rangeHighlightForeground"),
    overviewRulerLane: vscode.OverviewRulerLane.Center
  });
  readonly #focusDecoration = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: new vscode.ThemeColor("editor.findMatchHighlightBackground"),
    border: "1px solid",
    borderColor: new vscode.ThemeColor("editor.findMatchHighlightBorder"),
    overviewRulerColor: new vscode.ThemeColor("editorOverviewRuler.findMatchForeground"),
    overviewRulerLane: vscode.OverviewRulerLane.Right
  });
  #editor: vscode.TextEditor | undefined;
  #step: WalkthroughStep | undefined;

  constructor(root: vscode.Uri) {
    this.#root = root;
  }

  /** Opens `step`'s file beside the focus of the user's work; a file that is gone is reported, not thrown. */
  async show(step: WalkthroughStep): Promise<void> {
    this.#clearDecorations();
    this.#step = step;
    const uri = vscode.Uri.joinPath(this.#root, step.file);
    try {
      const document = await vscode.workspace.openTextDocument(uri);
      const editor = await vscode.window.showTextDocument(document, {
        viewColumn: vscode.ViewColumn.One,
        preserveFocus: true,
        preview: true
      });
      if (this.#step !== step) {
        return;
      }
      this.#editor = editor;
      this.#paint(document, step, undefined);
      const span = spanOf(step.lines, document.lineCount);
      if (span !== undefined) {
        editor.revealRange(toRange(span, document), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      }
    } catch {
      void vscode.window.showWarningMessage(`Walkthrough step file not found: ${step.file}`);
    }
  }

  /** Lights the lines of narrated sentence `sentence` (-1 for none: the whole step). */
  focusSentence(sentence: number): void {
    const editor = this.#editor;
    const step = this.#step;
    if (editor === undefined || step === undefined) {
      return;
    }
    const focus = this.#paint(editor.document, step, sentence);
    if (focus !== undefined) {
      editor.revealRange(toRange(focus, editor.document), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    }
  }

  clear(): void {
    this.#step = undefined;
    this.#clearDecorations();
    this.#editor = undefined;
  }

  dispose(): void {
    this.clear();
    this.#stepDecoration.dispose();
    this.#focusDecoration.dispose();
  }

  /** Paints the step's lines and the sentence's on top; returns the sentence's lines when it narrows the step. */
  #paint(document: vscode.TextDocument, step: WalkthroughStep, sentence: number | undefined): LineSpan | undefined {
    const editor = this.#editor;
    if (editor === undefined) {
      return undefined;
    }
    const whole = spanOf(step.lines, document.lineCount);
    editor.setDecorations(this.#stepDecoration, whole === undefined ? [] : [toRange(whole, document)]);
    const focus = sentence === undefined ? undefined : spanOf(focusLines(step, sentence), document.lineCount);
    const isNarrowing = focus !== undefined && sentence !== undefined && step.focus[sentence] !== undefined;
    editor.setDecorations(this.#focusDecoration, isNarrowing ? [toRange(focus, document)] : []);
    return isNarrowing ? focus : undefined;
  }

  #clearDecorations(): void {
    this.#editor?.setDecorations(this.#stepDecoration, []);
    this.#editor?.setDecorations(this.#focusDecoration, []);
  }
}
