import { svelte } from "lint-config/eslint/svelte";

export default svelte({
  ignores: [
    ".wxt/",
    ".output/",
    "**/out/",
    ".intellijPlatform/",
    "**/.svelte-check/",
    "**/.intellij-svelte/",
    "jetbrains/public/",
    "jetbrains/gen/"
  ]
});
