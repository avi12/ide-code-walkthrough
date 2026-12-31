<script lang="ts" module>
  import { defineSettingsPage, SettingsParent } from "intellij-svelte/entrypoints";

  export const entrypoint = defineSettingsPage({
    title: "__MSG_jb_title__",
    parent: SettingsParent.TOOLS
  });
</script>

<script lang="ts">
  import { onDestroy } from "svelte";
  import { followIdeLanguage } from "@/jetbrains/src/ide/language.ts";
  import { shownSettings } from "@/jetbrains/src/view/memory/swap-memory.ts";
  import { createVoiceCatalog, voiceListingSchema } from "@ide-code-walkthrough/shared";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { CheckBox, Label, Panel } from "intellij-svelte/components";
  import { CONFIG_KEYS } from "@ide-code-walkthrough/shared/settings";
  import type { SaveSetting, SettingsForm } from "@/jetbrains/src/settings/settings-form.ts";

  import AgentsSection from "@/jetbrains/entrypoints/shared/settings/AgentsSection.svelte";
  import NarrationSection from "@/jetbrains/entrypoints/shared/settings/NarrationSection.svelte";
  import VoiceSection from "@/jetbrains/entrypoints/shared/settings/VoiceSection.svelte";
  import { walkthrough } from "@/jetbrains/entrypoints/shared/walkthrough.ts";
  import "@/jetbrains/entrypoints/shared/palette.css";

  followIdeLanguage();

  const PAGE = "settings";

  // Each is replaced whole, never changed in place
  const left = shownSettings.take(PAGE);
  let form = $state.raw(left?.form);
  let values = $state.raw(left?.values);
  let agents = $state.raw(left?.agents ?? []);
  // The version before the swap may have listed them in another shape
  let listing = $state.raw(voiceListingSchema.safeParse(left?.listing).data);
  const catalog = $derived(listing && createVoiceCatalog(listing));
  let providerIcons = $state.raw(left?.providerIcons);
  // A hot swap makes this page anew: the next one goes on from what is on screen, not from an empty page
  onDestroy(() => {
    shownSettings.keep({
      name: PAGE,
      value: {
        form,
        values,
        agents,
        listing,
        providerIcons
      }
    });
  });

  async function load(settings: SettingsForm) {
    form = settings;
    values = settings.values();
    await Promise.all([reloadAgents(), reloadCatalog()]);
  }

  // The rows follow a logo that arrives and a tool that is installed while the page is open
  let stopWatch: (() => void) | undefined;
  // Told again after a hot swap, so the open page reads what the new code says
  const stopFollowing = walkthrough.follow(running => {
    stopWatch?.();
    stopWatch = running.settings.watchAgents(refreshAgents);
    void load(running.settings);
  });
  onDestroy(() => {
    stopFollowing();
    stopWatch?.();
  });

  async function save(change: Parameters<SaveSetting>[0]) {
    values = await form?.change(change);
  }

  async function chooseBaseUrl(choice: Parameters<SettingsForm["chooseBaseUrl"]>[0]) {
    values = await form?.chooseBaseUrl(choice);
  }

  function refreshAgents() {
    reloadAgents().catch((error: unknown) => console.error(error));
  }

  async function reloadAgents() {
    [agents = [], providerIcons] = await Promise.all([form?.agents(), form?.providerIcons()]);
  }

  async function reloadCatalog() {
    listing = await form?.voices();
  }
</script>

<Panel class="form">
  {#if form && values}
    <AgentsSection {agents} baseUrls={values.baseUrls} {form} onbaseurl={chooseBaseUrl} onkeyschange={reloadAgents} />
    <NarrationSection {catalog} {form} {providerIcons} {reloadCatalog} {save} {values} />
    <VoiceSection {save} {values} />

    <Panel class="apart">
      <CheckBox
        isSelected={values.isPadeReplyEnabled}
        onchange={({ isSelected }) => save({ key: CONFIG_KEYS.PADE_REPLY_ENABLED, value: isSelected })}
      >
        {translate("jb_offer_pade_reply")}
      </CheckBox>
    </Panel>
  {:else}
    <Label>{translate("jb_starting")}</Label>
  {/if}
</Panel>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-width: 480px;
    padding: 12px;
  }

  /* The sections are components of their own, laid out from here as one form */
  .form :global(.indented) {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-left: 20px;
  }

  .form :global(reveal) {
    transition: height 180ms ease-out;
  }

  /* Only the box and its words tick it, not the rest of the row */
  .form :global(check-box) {
    align-self: start;
  }

  .form :global(.header) {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-top: 12px;
  }

  .form :global(.header .title) {
    font-weight: 700;
  }

  .form :global(.header .rule) {
    flex: 1;
  }

  /* As youtube-time-manager sizes its lists: as tall as its rows, capped at a quarter of the window within bounds */
  .form :global(.agent-list) {
    max-height: clamp(120px, 25vh, 360px);
  }

  /* The help line and a compact search field share one row, so the filter costs no height */
  .form :global(.agent-head) {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-bottom: 4px;
  }

  .form :global(.agent-help) {
    flex: 1;
  }

  .form :global(.agent-search) {
    width: 180px;
  }

  .form :global(.agent-rows) {
    display: flex;
    flex-direction: column;
    padding-right: 4px;
  }

  /* One agent a row, as the IDE's AI Assistant lists them: logo, name, state, and its button at the end */
  .form :global(.agent-row) {
    display: flex;
    gap: 8px;
    align-items: center;
    height: 28px;
    transition: height 150ms ease-out;
  }

  /* A row the search no longer matches folds to nothing, and unfolds as the text matches it again */
  .form :global(.agent-row.folded) {
    height: 0;
  }

  .form :global(.agent-logo) {
    width: 16px;
    height: 16px;
  }

  .form :global(.agent-name) {
    flex: 1;
  }

  .form :global(.agent-status) {
    color: var(--muted);
  }

  .form :global(.agent-status.verified) {
    color: var(--success);
  }

  .form :global(.agent-status.failed) {
    color: var(--danger);
  }

  .form :global(.agent-row.ready .agent-status) {
    color: var(--success);
  }

  .form :global(.agent-fields) {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-left: 24px;
  }

  .form :global(.apart) {
    margin-top: 16px;
  }

  /* A dialog's buttons keep the arrow, as the IDE's own do */
  .form :global(button) {
    cursor: default;
  }

  .form :global(.help) {
    color: var(--muted);
  }

  .form :global(.row) {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  /* A row that is too narrow squeezes what has no least width, so the name and the input say theirs. The published
     intellij-svelte has no flex-shrink */
  .form :global(.row .name) {
    width: 110px;
    min-width: 110px;
  }

  /* One width for every input, so their right edges line up, whatever stands behind it */
  .form :global(.row .field) {
    width: 260px;
    min-width: 260px;
  }

  /* A line about a field starts where its outline does: the name's width and the row's gap, as the line and the field
     both stand 3px inside their own edge. Its own width: a margin is not taken off the width its text wraps to, which
     ran past the page's edge */
  .form :global(.beside-name) {
    width: 320px;
    margin-top: 4px;
    margin-left: 118px;
  }

  /* Beside the name as well, by its padding: what slides open is laid out without its own margins */
  .form :global(.account-line) {
    padding-top: 6px;
    padding-left: 118px;
  }

  /* A button stands 3px inside its own edge, and the picture lines up with the ones above it */
  .form :global(.avatar) {
    width: 24px;
    min-width: 24px;
    height: 24px;
    margin-left: 3px;
  }

  .form :global(.signed-in-as) {
    flex: 1;
    min-width: 0;
    color: var(--muted);
  }

  .form :global(.playback) {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 6px;
  }

  /* The language and the account fold away with the space to the voice between them, so the rows around keep one distance */
  .form :global(.voice-fields),
  .form :global(.voice-block) {
    display: flex;
    flex-direction: column;
  }

  /* Two blocks change places here, at one pace: one opens while the other closes. Height alone moves:
     fading them as well drew rows twice and lit the leaving one up again */
  .form :global(.voice-fields reveal) {
    transition: height 200ms ease-out;
  }

  .form :global(.voice-fields .above-field) {
    padding-bottom: 6px;
  }

  .form :global(.voice-fields .below-field) {
    padding-top: 6px;
  }

  @media (prefers-reduced-motion: reduce) {
    .form :global(reveal),
    .form :global(.voice-fields reveal) {
      transition: none;
    }
  }
</style>
