import { readThemeColors } from "intellij-svelte/ide";
import type { ThemeColors } from "intellij-svelte/ide";
import { matchMedia } from "intellij-svelte/web-apis";

let colors = $state<ThemeColors | undefined>();
let isWatching = false;

async function refresh() {
  colors = await readThemeColors();
}

/**
 * The IDE's colours of the moment, read again on every theme change; undefined until the first answer. The first call
 * starts the reading: at import the IDE may not be connected yet, such as when the dev server re-runs the entry.
 */
export function themeColors() {
  if (!isWatching) {
    isWatching = true;
    void refresh();
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      void refresh();
    });
  }

  return colors;
}
