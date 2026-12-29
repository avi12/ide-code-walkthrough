<script lang="ts">
  import { Key } from "@/vscode/utils/page/keys.ts";
  import { TextArea } from "vscode-svelte/components";
  import { directionOfText } from "@ide-code-walkthrough/shared/i18n";
  import { isSendKey } from "@ide-code-walkthrough/shared/page/text.ts";

  interface Props {
    placeholder: string;
    label: string;
    value: string;
    onsubmit: () => void;
    onescape?: (event: KeyboardEvent) => void;
    element?: HTMLTextAreaElement | undefined;
  }

  let { placeholder, label, value = $bindable(), onsubmit, onescape, element = $bindable() }: Props = $props();
</script>

<!-- Enter sends, Shift+Enter starts a new line; the box grows with its text through CSS `field-sizing` -->
<TextArea
  style={`direction: ${directionOfText(value)}`}
  class="field"
  autoGrow
  hideLabel
  {label}
  onkeydown={(event: KeyboardEvent) => {
    if (isSendKey(event)) {
      event.preventDefault();
      onsubmit();
    } else if (event.key === Key.ESCAPE) {
      onescape?.(event);
    }
  }}
  {placeholder}
  bind:value
  bind:element
/>
