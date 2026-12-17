import { readThemeColors } from "intellij-svelte/ide";
import type { ThemeColors } from "intellij-svelte/ide";
import { matchMedia } from "intellij-svelte/web-apis";

let colors = $state<ThemeColors | undefined>();

async function refresh() {
  colors = await readThemeColors();
}

void refresh();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  void refresh();
});

/** The IDE's colours of the moment, read again on every theme change; undefined until the first answer. */
export function themeColors() {
  return colors;
}
