<script lang="ts">
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Label, Panel, SvgImage, TextArea } from "intellij-svelte/components";
  import { matchMedia } from "intellij-svelte/web-apis";
  import { createSubscriber } from "svelte/reactivity";
  import { animateDiagram } from "@/jetbrains/src/diagram/animate-svg.ts";
  import type { DiagramDrawer } from "@/jetbrains/src/diagram/diagram-drawer.ts";
  import { type DiagramDrawing, DiagramDrawingKind } from "@/shared/src/node/diagram/draw-diagram.ts";
  import { ACCESSIBLE_NAMES } from "@ide-code-walkthrough/shared/chat";

  const MOST_SOURCE_ROWS = 12;

  const { source, draw, isPlaying }: {
    source: string;
    /** Whether the step is being read aloud, which is when the diagram moves. */
    isPlaying: boolean;
    draw: DiagramDrawer;
  } = $props();

  // A drawing stays on screen while the next one is made, so a theme change does not blank the card
  let drawing = $state<DiagramDrawing>();

  /** Called where the drawing is asked for, so that a change of the IDE's theme asks for it again. */
  const followTheme = createSubscriber(update => {
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener("change", update);
    return () => scheme.removeEventListener("change", update);
  });

  $effect(() => {
    followTheme();
    let isStale = false;
    void draw(source).then(result => {
      if (!isStale) {
        drawing = result;
      }
    });
    return () => {
      isStale = true;
    };
  });
</script>

<!-- The picture is vector art the IDE draws itself; a diagram the renderer cannot draw shows as its source -->
{#if drawing?.kind === DiagramDrawingKind.SVG}
  <SvgImage
    isAnimating={isPlaying}
    label={translate(ACCESSIBLE_NAMES.DIAGRAM)}
    svg={isPlaying ? animateDiagram(drawing.svg) : drawing.svg}
  />
{:else if drawing?.kind === DiagramDrawingKind.SOURCE}
  <Panel class="diagram-source">
    <Label class="muted">{translate("diagram_failed")}</Label>
    <TextArea
      class="mono"
      isReadOnly
      label={translate("diagram_source_label")}
      rows={Math.min(drawing.source.split("\n").length, MOST_SOURCE_ROWS)}
      value={drawing.source}
    />
  </Panel>
{:else}
  <Label class="muted">{translate("diagram_drawing")}</Label>
{/if}

<style>
  .diagram-source {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .mono {
    font-family: monospace;
  }

  .muted {
    color: var(--muted);
  }
</style>
