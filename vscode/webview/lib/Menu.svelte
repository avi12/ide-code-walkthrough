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
  function close() {
    return popover?.hidePopover();
  }
</script>

<!-- A native popover: the browser handles light dismiss, Escape and the top layer; CSS anchors it to its button -->
<button
  style:anchor-name={`--menu-${id}`}
  class="trigger"
  class:icon={iconOnly}
  aria-label={label}
  popovertarget={id}
  {title}
  type="button"
>
  {@render trigger()}
</button>
<div
  bind:this={popover}
  {id}
  style:position-anchor={`--menu-${id}`}
  class="menu"
  class:end={align === "end"}
  class:up={direction === "up"}
  aria-label={label}
  popover="auto"
  role="listbox"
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
    overflow-y: auto;
    min-width: max(14em, anchor-size(width));
    max-width: min(24em, calc(100vw - 16px));
    max-height: min(60vh, 28em);
    margin: 0;
    padding: 4px;
    border: 1px solid var(--menu-border);
    border-radius: var(--radius);
    background: var(--menu-bg);
    color: var(--menu-fg);
    white-space: nowrap;
    box-shadow: 0 2px 8px var(--menu-shadow);
    position-try-fallbacks: flip-block, flip-inline;
  }

  .menu.up {
    top: auto;
    bottom: calc(anchor(top) + 4px);
  }

  .menu.end {
    right: anchor(right);
    left: auto;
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
    gap: 8px;
    justify-content: flex-start;
    align-items: center;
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
    gap: 8px;
    align-items: center;
    margin-top: 6px;
    padding: 4px 8px;
    color: var(--muted);
    font-weight: 600;
    font-size: 0.85em;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .menu :global(.group:first-child) {
    margin-top: 0;
  }

  .menu :global(.indent) {
    width: calc(100% - 14px);
    margin-left: 14px;
  }

  .menu :global(.rule) {
    margin: 4px 0;
    border-top: 1px solid var(--menu-border);
  }
</style>
