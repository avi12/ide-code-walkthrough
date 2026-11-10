<script lang="ts">
  import { isSendKey } from "./text.ts";

  interface Props {
    placeholder: string;
    label: string;
    value: string;
    onsubmit: () => void;
    onescape?: () => void;
    element?: HTMLTextAreaElement | undefined;
  }

  let { placeholder, label, value = $bindable(), onsubmit, onescape, element = $bindable() }: Props = $props();
</script>

<!-- Enter sends, Shift+Enter starts a new line; the box grows with its text through CSS `field-sizing` -->
<textarea
  class="field"
  rows="1"
  {placeholder}
  aria-label={label}
  bind:value
  bind:this={element}
  onkeydown={event => {
    if (isSendKey(event)) {
      event.preventDefault();
      onsubmit();
    } else if (event.key === "Escape") {
      onescape?.();
    }
  }}
></textarea>
