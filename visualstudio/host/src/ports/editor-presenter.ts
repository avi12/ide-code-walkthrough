import type { WalkthroughStep } from "@ide-code-walkthrough/shared";
import { highlightPlan } from "@ide-code-walkthrough/shared/editor";
import type { HostPresenter } from "@ide-code-walkthrough/shared/host";
import { translate } from "@ide-code-walkthrough/shared/i18n";

import type { EditorShow } from "@/visualstudio/host/src/rpc/protocol.ts";

/** What the presenter asks of Visual Studio, and how it counts a file's lines. */
export interface EditorPorts {
  show(request: EditorShow): void;
  clear(): void;
  warn(message: string): void;
  /** How many lines a step's file has; undefined when it can't be read. */
  lineCountOf(file: string): Promise<number | undefined>;
  /** The step's file as Visual Studio opens it: absolute, forward slashes. */
  pathOf(step: WalkthroughStep): string;
}

/**
 * The editor's side of a walkthrough in Visual Studio: the host keeps the step and does the line math, and the
 * extension lights the final spans. There is no card in the editor, so the step is always centred.
 */
export function createEditorPresenter(ports: EditorPorts) {
  let current: WalkthroughStep | undefined;
  /** Of the current step's file; undefined until it is read. */
  let lineCount: number | undefined;
  let isEnabled = true;

  /** Lights the step's lines, and those of narrated sentence `sentence` on top of them. */
  function paint(sentence: number | undefined) {
    if (current === undefined || lineCount === undefined) {
      return;
    }

    const { whole, focus } = highlightPlan({
      step: current,
      lineCount,
      sentence
    });
    ports.show({
      file: ports.pathOf(current),
      step: whole ?? null,
      focus: focus ?? null
    });
  }

  async function show(step: WalkthroughStep) {
    current = step;
    lineCount = undefined;

    if (!isEnabled) {
      return;
    }

    const count = await ports.lineCountOf(ports.pathOf(step));
    // Another step, or the highlight switched off, while the file was read
    const isOutdated = current !== step || !isEnabled;
    if (isOutdated) {
      return;
    }

    if (count === undefined) {
      ports.clear();
      ports.warn(translate("step_file_missing", step.file));
      return;
    }

    lineCount = count;
    paint(undefined);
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
      if (isEnabled) {
        paint(sentence);
      }
    },
    /** Forgets the step and unlights its lines. */
    clear() {
      current = undefined;
      ports.clear();
    }
  } satisfies HostPresenter;
}
