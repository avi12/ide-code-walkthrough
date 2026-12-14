import type { Range } from "@/vscode/test/mock/types/text.ts";
import { Position } from "@/vscode/test/mock/types/text.ts";
import type { Uri } from "@/vscode/test/mock/types/uri.ts";
import type { Disposable } from "@/vscode/test/mock/types/values.ts";

export interface DecorationType extends Disposable {
  readonly options: Readonly<Record<string, unknown>>;
  isDisposed: boolean;
}

export interface DecorationCall {
  readonly options: Readonly<Record<string, unknown>>;
  readonly ranges: readonly Range[];
}

export class FakeDocument {
  readonly uri: Uri;
  readonly #lines: readonly string[];

  constructor(uri: Uri, lines: readonly string[]) {
    this.uri = uri;
    this.#lines = lines;
  }

  get lineCount() {
    return this.#lines.length;
  }

  lineAt(line: number) {
    const text = this.#lines[line];
    if (text === undefined) {
      throw new RangeError(`Illegal value for line: ${line}`);
    }

    return { text } satisfies { text: string };
  }
}

export class FakeTextEditor {
  readonly document: FakeDocument;
  readonly decorationCalls: DecorationCall[] = [];
  readonly revealed: Range[] = [];
  selection: {
    start: Position;
    end: Position;
    isEmpty: boolean;
  };

  constructor(document: FakeDocument) {
    this.document = document;
    this.selection = {
      start: new Position(0, 0),
      end: new Position(0, 0),
      isEmpty: true
    };
  }

  setDecorations(type: DecorationType, ranges: readonly Range[]) {
    this.decorationCalls.push({
      options: type.options,
      ranges
    });
  }

  revealRange(range: Range) {
    this.revealed.push(range);
  }

  select(start: Position, end: Position) {
    this.selection = {
      start,
      end,
      isEmpty: start.line === end.line && start.character === end.character
    };
  }
}
