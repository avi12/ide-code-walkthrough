<script generics="Value" lang="ts">
  import { Reveal } from "intellij-svelte/components";
  import type { Snippet } from "svelte";

  // In view while there is something to show. What slides away keeps what it showed: emptied at once, it would have no
  // height left to slide, and everything under it would jump
  const { value, children }: {
    value: Value | undefined;
    /** One element, made from the value. */
    children: Snippet<[Value]>;
  } = $props();

  let last: Value | undefined;
  const shown = $derived.by(() => {
    if (value !== undefined) {
      last = value;
    }

    return last;
  });
</script>

<Reveal isOpen={value !== undefined}>
  {#if shown !== undefined}
    {@render children(shown)}
  {/if}
</Reveal>
