// A text box's caret and keyboard focus, kept as they change and given back when the box next shows
import type { TextSelection } from "@ide-code-walkthrough/shared/chat";
import { untrack } from "svelte";

import type { TextBox, UiMemory } from "@/jetbrains/src/view/memory/ui-memory.ts";

interface RestoredArea {
  focus(): void;
  setSelectionRange(range: TextSelection): void;
}

/** Where a box's caret is kept. A box that is reused for another text names which one it holds in `of`. */
interface CaretStore {
  of(): string;
  read(): TextSelection | undefined;
  keep(selection: TextSelection): void;
}

/** The boxes already shown, by run of the plugin: one that shows again later must not take the keyboard back. */
const shownBoxes = new WeakMap<UiMemory, readonly TextBox[]>();

/** Call while a component starts, and spread what it returns on the box's `TextArea`. */
export function rememberTextBox({
  memory,
  box,
  area,
  caret = {
    of: () => box,
    read: () => memory().read().selections?.[box],
    keep: selection =>
      memory().keep({
        selections: {
          ...memory().read().selections,
          [box]: selection
        }
      })
  }
}: {
  memory: () => UiMemory;
  box: TextBox;
  area: () => RestoredArea | undefined;
  caret?: CaretStore;
}) {
  const kept = untrack(() => memory().read());
  const text = $derived(caret.of());
  let selection: TextSelection | undefined;
  let restored: string | undefined;

  // Read before the box, showing this text, reports a caret of its own
  $effect.pre(() => {
    const isHolding = text !== "";
    if (isHolding) {
      selection = untrack(() => caret.read());
    }
  });

  $effect(() => {
    const shown = area();
    const holding = text;
    const isRestored = restored === holding;
    if (!shown || isRestored) {
      return;
    }

    restored = holding;
    untrack(() => {
      if (selection) {
        shown.setSelectionRange(selection);
      }

      const boxes = shownBoxes.get(memory()) ?? [];
      const isGivenKeyboard = !boxes.includes(box) && kept.focusedBox === box;
      shownBoxes.set(memory(), [...boxes, box]);

      if (isGivenKeyboard) {
        shown.focus();
      }
    });
  });

  return {
    onfocus() {
      memory().keep({ focusedBox: box });
    },
    onblur() {
      const isRecorded = memory().read().focusedBox === box;
      if (isRecorded) {
        memory().keep({ focusedBox: undefined });
      }
    },
    onselectionchange({ selectionStart, selectionEnd }: TextSelection) {
      caret.keep({
        selectionStart,
        selectionEnd
      });
    }
  };
}
