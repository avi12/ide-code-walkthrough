import type { WalkthroughStep } from "@ide-code-walkthrough/shared";
import { highlightPlan } from "@ide-code-walkthrough/shared/editor";
import type { HostPresenter } from "@ide-code-walkthrough/shared/host";

import type { EditorShow } from "@/visualstudio/host/src/rpc/protocol.ts";

/** What the presenter asks of Visual Studio, and how it reads a file's lines. */
export interface EditorPorts {
  show(request: EditorShow): void;
  clear(): void;
  warn(message: string): void;
  /** The lines of a step's file; undefined when it can't be read. */
  readLines(file: string): Promise<readonly string[] | undefined>;
  /** The step's file as Visual Studio opens it: absolute, forward slashes. */
  pathOf(step: WalkthroughStep): string;
}

interface Shown {
  readonly step: WalkthroughStep;
  readonly lineCount: number;
}

/**
 * The editor's side of a walkthrough in Visual Studio: the host keeps the step and does the line math, and the
 * extension lights the final spans. There is no card in the editor, so the step is always centred.
 */
export function createEditorPresenter(ports: EditorPorts) {
  let current: WalkthroughStep | undefined;
  let shown: Shown | undefined;
  let isEnabled = true;

  /** Lights the step's lines, and those of narrated sentence `sentence` on top of them. */
  function paint({ lit, sentence }: { lit: Shown; sentence: number | undefined }) {
    const { whole, focus } = highlightPlan({
      step: lit.step,
      lineCount: lit.lineCount,
      sentence
    });
    ports.show({
      file: ports.pathOf(lit.step),
      step: whole ?? null,
      focus: focus ?? null,
      reveal: "center"
    });
  }

  async function show(step: WalkthroughStep) {
    current = step;
    shown = undefined;

    if (!isEnabled) {
      return;
    }

    const lines = await ports.readLines(ports.pathOf(step));
    if (current !== step) {
      return;
    }

    if (lines === undefined) {
      ports.clear();
      ports.warn(`Walkthrough step file not found: ${step.file}`);
      return;
    }

    shown = {
      step,
      lineCount: lines.length
    };
    paint({
      lit: shown,
      sentence: undefined
    });
  }

  return {
    get isEnabled() {
      return isEnabled;
    },
    /** Turns the lit lines off or on; the step stays remembered, so turning them on lights it again. */
    async setEnabled(isOn: boolean) {
      isEnabled = isOn;

      if (!isOn) {
        ports.clear();
        return;
      }

      if (current !== undefined) {
        await show(current);
      }
    },
    /** Opens the step's file and lights its lines while the highlight is on; a file that is gone is reported. */
    show,
    /** Lights the lines of narrated sentence `sentence` (-1 for none: the whole step). */
    focusSentence(sentence: number) {
      const lit = shown;
      if (!isEnabled || lit === undefined) {
        return;
      }

      paint({
        lit,
        sentence
      });
    },
    /** Forgets the step and unlights its lines. */
    clear() {
      current = undefined;
      shown = undefined;
      ports.clear();
    }
  } satisfies HostPresenter;
}

/** The editor's side of a walkthrough; see `createEditorPresenter`. */
export type EditorPresenter = ReturnType<typeof createEditorPresenter>;
