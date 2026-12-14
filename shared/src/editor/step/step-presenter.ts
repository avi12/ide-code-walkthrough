import { LineMark } from "@/shared/src/editor/editor-port.ts";
import type { EditorCard, EditorFile, EditorPort, LineMarks } from "@/shared/src/editor/editor-port.ts";
import { highlightPlan } from "@/shared/src/editor/highlight/highlight-plan.ts";
import type { LineSpan } from "@/shared/src/editor/highlight/line-math.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type { WalkthroughStep } from "@/shared/src/index.ts";

interface Shown<File extends EditorFile> {
  readonly step: WalkthroughStep;
  readonly file: File;
  stepMarks: LineMarks | undefined;
  focusMarks: LineMarks | undefined;
  /** Counts the sentences focused, so that a slow one does not paint over a later one. */
  focusTurn: number;
}

/**
 * Shows the walkthrough's current step in the IDE: opens the file at the step, lights its lines, puts the step's card
 * under them and, while narration plays, lights the lines of the sentence being spoken on top.
 */
export function createStepPresenter<File extends EditorFile>(port: EditorPort<File>) {
  let current: Shown<File> | undefined;
  let mountedCard: EditorCard<File> | undefined;
  let shownStep: WalkthroughStep | undefined;
  let isOn: boolean = true;
  /** Counts the steps shown and dismissed, so that a file still opening for an earlier one is dropped. */
  let turnCount: number = 0;

  /** Turns the lit lines and the card off or on; the step stays remembered, so turning them on shows it again. */
  async function setEnabled(isEnabled: boolean) {
    isOn = isEnabled;

    if (!isEnabled) {
      await dismiss();
      return;
    }

    if (shownStep !== undefined) {
      await show(shownStep);
    }
  }

  /** Opens `step`'s file at the step and shows it; a file that is gone is reported, not thrown. */
  async function show(step: WalkthroughStep) {
    await showAt({
      step,
      isFocusKept: false
    });
  }

  /** Shows `step` again after a swap or a restart, leaving the keyboard where it is. */
  async function restore(step: WalkthroughStep) {
    await showAt({
      step,
      isFocusKept: true
    });
  }

  async function showAt({ step, isFocusKept }: { step: WalkthroughStep; isFocusKept: boolean }) {
    turnCount += 1;
    const turn: number = turnCount;
    shownStep = step;
    const removal: Promise<void> = removeMarks();
    const isHidden: boolean = !isOn && !port.isShowingStepsWhileOff;
    if (isHidden) {
      await removal;
      return;
    }

    const opening: Promise<File | null> = port.openFile(step.file).catch((error: unknown) => {
      console.warn(`Code Walkthrough could not open ${step.file}:`, error);
      return null;
    });
    const [file]: [File | null, void] = await Promise.all([opening, removal]);
    if (turn !== turnCount) {
      return;
    }

    if (file === null) {
      port.warn(translate("step_file_missing", step.file));
      await closeCard();
      return;
    }

    const { whole } = highlightPlan({
      step,
      lineCount: file.lineCount,
      sentence: undefined
    });
    if (whole === undefined) {
      return;
    }

    await port.showFile({
      file,
      lines: whole,
      isLit: isOn,
      isFocusKept
    });
    const isStepLeft: boolean = turn !== turnCount || !isOn;
    if (isStepLeft) {
      return;
    }

    const shown: Shown<File> = {
      step,
      file,
      stepMarks: undefined,
      focusMarks: undefined,
      focusTurn: 0
    };
    current = shown;
    await present({
      shown,
      lines: whole
    });
  }

  /**
   * Lights the lines of narrated sentence `sentence` (-1 for none: the whole step), moves the card right under them
   * and scrolls their first line to the top. With none, the card goes back under the step.
   */
  async function focusSentence(sentence: number) {
    const shown: Shown<File> | undefined = current;
    if (shown === undefined) {
      return;
    }

    shown.focusTurn += 1;
    const focusTurn: number = shown.focusTurn;
    function isSuperseded() {
      return current !== shown || shown?.focusTurn !== focusTurn;
    }
    const { file } = shown;
    const { whole, focus } = highlightPlan({
      step: shown.step,
      lineCount: file.lineCount,
      sentence
    });
    const earlier: LineMarks | undefined = shown.focusMarks;
    shown.focusMarks = undefined;
    await earlier?.remove();

    if (isSuperseded()) {
      return;
    }

    if (focus !== undefined) {
      const marks: LineMarks = await port.highlight({
        file,
        lines: focus,
        mark: LineMark.FOCUS
      });
      if (isSuperseded()) {
        await marks.remove();
        return;
      }

      shown.focusMarks = marks;
    }

    const lines: LineSpan | undefined = focus ?? whole;
    if (lines === undefined) {
      return;
    }

    // A card whose editor closed stays gone: the next step mounts a new one
    await mountedCard
      ?.moveTo({
        file,
        lines
      })
      .catch(() => undefined);

    const isScrollDue: boolean = focus !== undefined && !isSuperseded();
    if (isScrollDue && focus !== undefined) {
      await port.scrollToTop({
        file,
        line: focus.startLine
      });
    }
  }

  async function clear() {
    shownStep = undefined;
    await dismiss();
  }

  function dispose() {
    void clear();
    port.dispose();
  }

  async function present({ shown, lines }: { shown: Shown<File>; lines: LineSpan }) {
    const { file } = shown;
    const stepMarks: LineMarks = await port.highlight({
      file,
      lines,
      mark: LineMark.STEP
    });
    if (current !== shown) {
      await stepMarks.remove();
      return;
    }

    shown.stepMarks = stepMarks;
    const place = {
      file,
      lines
    };
    const isMoved: boolean | undefined = await mountedCard?.moveTo(place).then(
      () => true,
      () => false
    );
    if (!isMoved) {
      // There is no card yet, or the one there would not move: it goes first, so there are never two
      const stuck: EditorCard<File> | undefined = mountedCard;
      mountedCard = undefined;

      if (stuck !== undefined) {
        // Its editor may have closed and taken it along already
        await port.closeCard(stuck).catch(() => undefined);
      }

      const card: EditorCard<File> = await port.mountCard(place);
      const isSuperseded: boolean = mountedCard !== undefined || current !== shown;
      if (isSuperseded) {
        await card.dispose();
        return;
      }

      mountedCard = card;
    }

    // The code starts at the top of the editor, so the card, which may be pinned to the bottom, is not over it
    await port.scrollToTop({
      file,
      line: lines.startLine
    });
  }

  async function removeMarks() {
    const shown: Shown<File> | undefined = current;
    current = undefined;
    await Promise.all([shown?.stepMarks?.remove(), shown?.focusMarks?.remove()]);
  }

  async function closeCard() {
    const card: EditorCard<File> | undefined = mountedCard;
    mountedCard = undefined;
    await port.closeCard(card);
  }

  async function dismiss() {
    turnCount += 1;
    await Promise.all([removeMarks(), closeCard()]);
  }

  return {
    get isEnabled() {
      return isOn;
    },
    setEnabled,
    show,
    restore,
    focusSentence,
    clear,
    dispose
  };
}

/** What `createStepPresenter` returns. */
export type StepPresenter<File extends EditorFile> = ReturnType<typeof createStepPresenter<File>>;
