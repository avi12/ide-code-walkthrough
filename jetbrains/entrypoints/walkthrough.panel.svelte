<script lang="ts" module>
  import { definePanel, PanelLocation } from "intellij-svelte/entrypoints";

  export const entrypoint = definePanel({
    title: "__MSG_jb_title__",
    location: PanelLocation.RIGHT,
    icon: "icons/walkthrough.svg"
  });
</script>

<script lang="ts">
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Label, Panel } from "intellij-svelte/components";
  import type { Running } from "@/jetbrains/src/walkthrough.ts";

  import Chat from "@/jetbrains/entrypoints/shared/chat/Chat.svelte";
  import { walkthrough } from "@/jetbrains/entrypoints/shared/walkthrough.ts";

  let chat: Running["chat"] | undefined = $state();

  void walkthrough.ready().then(running => {
    chat = running.chat;
  });
</script>

<Panel class="root">
  {#if chat}
    <Chat binding={chat} />
  {:else}
    <Label class="fill">{translate("jb_starting")}</Label>
  {/if}
</Panel>

<style>
  .root {
    display: flex;
    flex-direction: column;
    align-items: stretch;
  }

  .fill {
    flex: 1;
  }
</style>
