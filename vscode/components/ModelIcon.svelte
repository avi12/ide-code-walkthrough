<script lang="ts">
  import { AgentBadge } from "@ide-code-walkthrough/shared/protocol";

  // The logo is a downloaded SVG, so it is only ever a mask: it takes the text's colour and can run nothing
  const { logo, badge }: {
    logo?: string | undefined;
    badge?: AgentBadge | undefined 
  } = $props();
</script>

<span class="icon" aria-hidden="true">
  {#if logo}
    <span style:mask-image={`url("${logo}")`} class={["logo", { "is-badged": badge }]}></span>
  {:else}
    <svg class={["placeholder", { "is-badged": badge }]} viewBox="0 0 16 16">
      <path d="M8 2l5.2 3v6L8 14l-5.2-3V5z" />
    </svg>
  {/if}
  {#if badge}
    <svg class="badge" viewBox="8 8 8 8">
      {#if badge === AgentBadge.KEY}
        <circle cx="10.4" cy="11.6" r="1.5" />
        <path d="M11.5 12.7l3 3M13.4 14.6l1.2-1.2" />
      {:else}
        <path d="M9 12.6l3-2.8 3 2.8M10 12v3.2h4V12" />
      {/if}
    </svg>
  {/if}
</span>

<style>
  .icon {
    position: relative;
    display: inline-block;
    flex: none;
    width: 16px;
    height: 16px;
  }

  .logo,
  .placeholder {
    display: block;
    width: 100%;
    height: 100%;

    &.is-badged {
      width: 75%;
      height: 75%;
    }
  }

  .logo {
    background-color: currentColor;
    mask-position: center;
    mask-size: contain;
    mask-repeat: no-repeat;
  }

  svg {
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.3;
  }

  .badge {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 8px;
    height: 8px;
  }
</style>
