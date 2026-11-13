<script lang="ts">
  import { renderDiagram } from "./mermaid-render.ts";
  import { theme } from "./theme.svelte.ts";

  type Drawing = { readonly state: "drawing" } | {
    readonly state: "drawn";
    readonly svg: string 
  } | {
    readonly state: "failed";
    readonly message: string 
  };

  const { source }: { source: string } = $props();
  let drawing = $state<Drawing>({ state: "drawing" });

  $effect(() => {
    const currentSource = source;
    const kind = theme.kind;
    let isStale = false;
    drawing = { state: "drawing" };
    renderDiagram({
      source: currentSource,
      kind 
    }).then(
      svg => {
        if (!isStale) {
          drawing = {
            state: "drawn",
            svg 
          };
        }
      },
      (error: unknown) => {
        if (!isStale) {
          drawing = {
            state: "failed",
            message: error instanceof Error ? error.message : String(error) 
          };
        }
      }
    );
    return () => {
      isStale = true;
    };
  });
</script>

<div class="diagram" class:drawing={drawing.state === "drawing"} class:failed={drawing.state === "failed"}>
  {#if drawing.state === "drawing"}
    <span class="muted">Drawing diagram</span>
  {:else if drawing.state === "drawn"}
    <!-- Mermaid renders with securityLevel "strict", which sanitises the SVG it returns -->
    {@html drawing.svg}
  {:else}
    <div class="error">The diagram could not be drawn: {drawing.message}</div>
    <pre class="mono">{source}</pre>
  {/if}
</div>

<style>
  .diagram {
    overflow-x: auto;
    margin-block: 0 0.6em;
    margin-inline: 0;
    padding: 8px;
    border: 1px solid var(--divider);
    border-radius: var(--radius);
    text-align: center;
  }

  /* Holds the diagram's place while it draws, so what follows does not jump when it arrives */
  .diagram.drawing {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 120px;
  }

  .diagram.failed {
    text-align: left;
  }

  .error {
    margin-bottom: 4px;
    color: var(--error);
  }

  .diagram :global(svg) {
    max-width: 100%;
    height: auto;
  }

  /* Diagrams move where something moves: nodes pop in one after another, and the lines carry a flow along them */
  .diagram :global(:is(.node, .actor, .statediagram-state, .classGroup, .entityBox)) {
    transform-origin: center;
    transform-box: fill-box;
    animation: pop 400ms var(--ease-pop) both;
    animation-delay: calc(sibling-index() * 70ms);
  }

  .diagram :global(:is(.flowchart-link, .messageLine0, .transition, .relation, .edge-pattern-solid)) {
    stroke-dasharray: 6 5;
    animation: flow 900ms linear infinite;
  }

  @keyframes pop {
    from {
      opacity: 0;
      scale: 0.85;
    }
  }

  @keyframes flow {
    to {
      stroke-dashoffset: -22;
    }
  }
</style>
