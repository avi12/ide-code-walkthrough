<script lang="ts">
  import type { StepView } from "@ide-code-walkthrough/shared/protocol";
  import Composer from "@/vscode/webview/lib/Composer.svelte";
  import ReplyTargetToggle from "@/vscode/webview/lib/ReplyTargetToggle.svelte";
  import { send } from "@/vscode/webview/lib/host.ts";

  const { step }: { step: StepView } = $props();
  let text = $state("");
  let element = $state<HTMLTextAreaElement>();
  const sendLabel = $derived(step.replyTarget === "PADE" ? "Send to PADE" : "Reply");

  export function focus(): void {
    element?.focus();
  }

  function submit(): void {
    const reply = text.trim();
    if (reply) {
      send({ type: "stepReply", text: reply });
      text = "";
    }
  }
</script>

<form
  onsubmit={event => {
    event.preventDefault();
    submit();
  }}
>
  <Composer
    placeholder="Ask about this step"
    label="Reply"
    bind:value={text}
    bind:element
    onsubmit={submit}
    onescape={() => element?.blur()}
  />
  {#if step.canReplyToPade}
    <ReplyTargetToggle current={step.replyTarget} />
  {/if}
  <button class="primary" type="submit">{sendLabel}</button>
</form>

<style>
  form {
    display: flex;
    align-items: flex-end;
    gap: var(--gap);
    margin: 8px 0 0;
  }

  form :global(textarea) {
    flex: 1;
    min-width: 0;
    max-height: 160px;
  }
</style>
