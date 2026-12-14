import type { ProjectPath } from "@ide-code-walkthrough/shared";
import { LineMark } from "@ide-code-walkthrough/shared/editor";
import type { CardPlace, EditorCard, EditorFile, EditorPort, LineSpan } from "@ide-code-walkthrough/shared/editor";

// Resolved by the host at every paint, so the highlights follow the IDE theme live
const STEP_BACKGROUND: string = "color-mix(in srgb, accent 14%, background)";
const FOCUS_BACKGROUND: string = "color-mix(in srgb, accent 34%, background)";

/** The IDE theme's accent, which marks the step in the gutter and on the scrollbar. */
const ACCENT_COLOR: string = "accent";

const LAYER = {
  STEP: "additionalSyntax",
  FOCUS: "selection"
} as const;

interface Highlight {
  readonly path: string;
  readonly ranges: readonly LineSpan[];
  readonly style: {
    readonly background: string;
    readonly gutterColor?: string;
    readonly stripeColor?: string;
    readonly layer: (typeof LAYER)[keyof typeof LAYER];
  };
}

const STYLE = {
  [LineMark.STEP]: {
    background: STEP_BACKGROUND,
    gutterColor: ACCENT_COLOR,
    stripeColor: ACCENT_COLOR,
    layer: LAYER.STEP
  },
  [LineMark.FOCUS]: {
    background: FOCUS_BACKGROUND,
    layer: LAYER.FOCUS
  }
} as const satisfies Record<LineMark, Highlight["style"]>;

/** Where an embed goes: under `afterLine`, keeping the code from `keepInViewFromLine` to there in view. */
interface EmbedTarget {
  readonly path: string;
  readonly afterLine: number;
  readonly keepInViewFromLine: number;
}

/** The step card under the code: one for the whole walkthrough, moved from step to step so its page never reloads. */
interface Embed {
  moveTo(target: EmbedTarget): Promise<void>;
  dispose(): Promise<void>;
}

/** The IDE calls the adapter makes, so it can be driven without an IDE. */
export interface EditorCalls {
  /** `isFocused: false` brings the file forward and leaves the keyboard where it is. */
  openFile(file: { path: string; line: number; isFocused: boolean }): Promise<void>;
  readDocument(path: string): Promise<{ readonly text: string } | null>;
  addHighlighters(highlight: Highlight): Promise<{ remove(): Promise<void> }>;
  scrollTo(target: { path: string; line: number; block?: "start" }): Promise<void>;
  mountCard(target: EmbedTarget): Promise<Embed>;
  warn(message: string): void;
}

interface IdeFile extends EditorFile {
  readonly path: string;
}

/** The lines with text: the empty line after a final line break is no line a step can light or hang a card under. */
export function lineCountOf(text: string) {
  const lines: string[] = text.split(/\r\n|\r|\n/);
  const hasFinalBreak: boolean = lines.length > 1 && lines.at(-1) === "";
  return hasFinalBreak ? lines.length - 1 : lines.length;
}

function embedTarget({ file, lines }: CardPlace<IdeFile>) {
  return {
    path: file.path,
    afterLine: lines.endLine,
    keepInViewFromLine: lines.startLine
  } satisfies EmbedTarget;
}

/** The step presenter's editor, answered by a JetBrains IDE: the card is an embed under the lines. */
export function ideEditorPort({
  calls,
  absolutePath
}: {
  calls: EditorCalls;
  absolutePath: (file: ProjectPath) => string;
}) {
  return {
    isShowingStepsWhileOff: false,
    async openFile(file) {
      const path: string = absolutePath(file);
      const document: { readonly text: string } | null = await calls.readDocument(path);
      return document === null
        ? null
        : {
            path,
            lineCount: lineCountOf(document.text)
          };
    },
    showFile({ file, lines, isFocusKept }) {
      return calls.openFile({
        path: file.path,
        line: lines.startLine,
        isFocused: !isFocusKept
      });
    },
    highlight: ({ file, lines, mark }) =>
      calls.addHighlighters({
        path: file.path,
        ranges: [lines],
        style: STYLE[mark]
      }),
    async mountCard(place) {
      const embed: Embed = await calls.mountCard(embedTarget(place));
      return {
        moveTo: next => embed.moveTo(embedTarget(next)),
        dispose: () => embed.dispose()
      } satisfies EditorCard<IdeFile>;
    },
    async closeCard(card) {
      await card?.dispose();
    },
    scrollToTop: ({ file, line }) =>
      calls.scrollTo({
        path: file.path,
        line,
        block: "start"
      }),
    warn(message) {
      calls.warn(message);
    },
    // Nothing is held that outlives the marks and the card
    dispose: () => undefined
  } satisfies EditorPort<IdeFile>;
}
