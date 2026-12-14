import type { SendToHost } from "@ide-code-walkthrough/shared/page/step-session.svelte.ts";
import { addHighlighters, mountEmbed, openFile, readDocument, scrollTo } from "intellij-svelte/ide";
import type { Component } from "svelte";

import type { DiagramDrawer } from "@/jetbrains/src/diagram/diagram-drawer.ts";
import type { StepPort } from "@/jetbrains/src/host/surface-ports.ts";
import type { EditorCalls } from "@/jetbrains/src/ide/editor-port.ts";
import type { Icons } from "@/jetbrains/src/view/art/icons.ts";
import type { UiMemory } from "@/jetbrains/src/view/memory/ui-memory.ts";

/**
 * What the step card's component takes: what draws its diagram, the pickers' icons, what was typed in it, the line
 * the host updates the card by, and what the card asks of the host.
 */
export interface StepEmbedProps {
  readonly drawDiagram: DiagramDrawer;
  readonly icons: Icons;
  readonly memory: UiMemory;
  readonly port: StepPort;
  readonly send: SendToHost;
}

/** The calls of the step presenter's editor port, answered by the IDE; the card is `stepEmbed` under the code. */
export function ideEditorCalls({
  stepEmbed,
  card,
  warn
}: {
  stepEmbed: Component<StepEmbedProps>;
  card: StepEmbedProps;
  warn: (message: string) => void;
}) {
  return {
    openFile,
    readDocument,
    async addHighlighters({ path, ranges, style }) {
      const marks = await addHighlighters({
        path,
        ranges: [...ranges],
        style
      });
      return {
        remove: () => marks.remove()
      };
    },
    scrollTo,
    mountCard: ({ path, afterLine, keepInViewFromLine }) =>
      mountEmbed({
        component: stepEmbed,
        props: card,
        path,
        afterLine,
        keepInViewFromLine,
        // The card stays on screen however tall the code and the card are
        isSticky: true,
        isSelfScrolling: true
      }),
    warn
  } satisfies EditorCalls;
}
