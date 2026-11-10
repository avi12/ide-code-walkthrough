<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    label: string;
    title: string;
    direction?: "up" | "down";
    align?: "start" | "end";
    iconOnly?: boolean;
    trigger: Snippet;
    children: Snippet<[() => void]>;
  }

  const { label, title, direction = "down", align = "start", iconOnly = false, trigger, children }: Props = $props();
  const id = $props.id();
  let popover = $state<HTMLElement>();
  const close = (): void => popover?.hidePopover();
</script>

<!-- A native popover: the browser handles light dismiss, Escape and the top layer; CSS anchors it to its button -->
<button
  class="trigger"
  class:icon={iconOnly}
  type="button"
  popovertarget={id}
  aria-label={label}
  {title}
  style:anchor-name={`--menu-${id}`}
>
  {@render trigger()}
</button>
<div
  {id}
  bind:this={popover}
  popover="auto"
  class="menu"
  class:up={direction === "up"}
  class:end={align === "end"}
  style:position-anchor={`--menu-${id}`}
  role="listbox"
  aria-label={label}
>
  {@render children(close)}
</div>

<style>
  .trigger {
    max-width: 14em;
    border-color: var(--input-border);
    white-space: nowrap;
  }

  .trigger.icon {
    max-width: none;
  }

  .trigger:has(+ :popover-open) {
    background: var(--hover-bg);
  }

  .menu {
    position: fixed;
    inset: auto;
    top: calc(anchor(bottom) + 4px);
    left: anchor(left);
    min-width: max(14em, anchor-size(width));
    max-width: min(24em, calc(100vw - 16px));
    max-height: min(60vh, 28em);
    margin: 0;
    padding: 4px;
    overflow-y: auto;
    border: 1px solid var(--menu-border);
    border-radius: var(--radius);
    background: var(--menu-bg);
    color: var(--menu-fg);
    box-shadow: 0 2px 8px var(--menu-shadow);
    white-space: nowrap;
    position-try-fallbacks: flip-block, flip-inline;
  }

  .menu.up {
    top: auto;
    bottom: calc(anchor(top) + 4px);
  }

  .menu.end {
    left: auto;
    right: anchor(right);
  }

  .menu:popover-open {
    animation: open 120ms var(--ease-pop);
  }

  @keyframes open {
    from {
      opacity: 0;
      translate: 0 -4px;
    }
  }

  .menu :global(.item) {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    width: 100%;
    min-height: 26px;
    padding: 3px 8px;
    border: 0;
    border-radius: var(--radius);
    text-align: left;
  }

  .menu :global(.item[aria-selected="true"]) {
    background: var(--selected-bg);
    color: var(--selected-fg);
    outline: 1px solid var(--selected-outline);
    outline-offset: -1px;
  }

  .menu :global(.item span) {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .menu :global(.group) {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 6px;
    padding: 4px 8px;
    color: var(--muted);
    font-size: 0.85em;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .menu :global(.group:first-child) {
    margin-top: 0;
  }

  .menu :global(.indent) {
    margin-left: 14px;
    width: calc(100% - 14px);
  }

  .menu :global(.rule) {
    margin: 4px 0;
    border-top: 1px solid var(--menu-border);
  }
</style>
