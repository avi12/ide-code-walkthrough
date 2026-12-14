<script lang="ts">
  import "@vscode/codicons/dist/codicon.css";

  // The icon before a button's words; the words alone name the button
  const { name }: { name: string } = $props();
</script>

<span class="codicon codicon-{name}" aria-hidden="true"></span>

<style>
  .codicon {
    vertical-align: text-bottom;
    margin-inline-end: 4px;
  }
</style>
