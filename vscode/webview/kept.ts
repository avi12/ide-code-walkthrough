// What the pages keep while an edit under the development server makes their components anew, in the page as it is.
import type { ChatView, StepView, VoiceTypingView } from "@ide-code-walkthrough/shared/protocol";
import { on } from "svelte/events";
import { keep } from "vscode-svelte/page";

/** The chat as the host last told it, and the question being typed. */
export function keptChat() {
  return keep<{
    view: ChatView | undefined;
    prompt: string;
    voiceTyping: VoiceTypingView | undefined;
  }>({
    key: "chat",
    create: () => ({
      view: undefined,
      prompt: "",
      voiceTyping: undefined
    })
  });
}

/** The step on the card, which the host does not send again for a card made anew in the same page. */
export function keptStep() {
  return keep<{ view: StepView | undefined }>({
    key: "step",
    create: () => ({ view: undefined })
  });
}

/**
 * An attachment that keeps how far an element is scrolled.
 *
 * @param key - Names the element within the page.
 */
export function keptScroll(key: string) {
  const kept = keep({
    key: `scroll:${key}`,
    create: () => ({ top: 0 })
  });
  return (element: HTMLElement) => {
    element.scrollTop = kept.top;
    return on(element, "scroll", () => {
      kept.top = element.scrollTop;
    });
  };
}

/**
 * Hands the keyboard and the caret on to a field made anew, so whoever was typing in the last one types on. Call it with
 * each new field.
 *
 * @param key - Names the field within the page.
 * @returns What stops watching the field.
 */
export function keepTyping({ key, field }: { key: string; field: HTMLTextAreaElement }) {
  const kept = keep<{ field: HTMLTextAreaElement | undefined }>({
    key: `typing:${key}`,
    create: () => ({ field: undefined })
  });

  // Once the page has settled: the last field may leave it only after this one came
  queueMicrotask(() => {
    const { field: last } = kept;
    const isReplaced = last !== undefined && !last.isConnected && field.isConnected;
    if (!isReplaced) {
      return;
    }

    kept.field = field;
    field.focus();
    field.setSelectionRange(last.selectionStart, last.selectionEnd);
  });

  const stops = [
    on(field, "focus", () => {
      kept.field = field;
    }),
    on(field, "blur", () => {
      // A field taken out of the page loses the keyboard too, which is not the user going elsewhere
      queueMicrotask(() => {
        const isLeft = field.isConnected && kept.field === field;
        if (isLeft) {
          kept.field = undefined;
        }
      });
    })
  ];
  return () => {
    for (const stop of stops) {
      stop();
    }
  };
}
