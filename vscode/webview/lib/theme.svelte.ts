export type ThemeKind = "light" | "dark" | "high-contrast";

function currentKind(): ThemeKind {
  const { classList } = document.body;
  if (classList.contains("vscode-high-contrast") || classList.contains("vscode-high-contrast-light")) {
    return "high-contrast";
  }

  return classList.contains("vscode-light") ? "light" : "dark";
}

/** The theme VS Code applied to the body; follows a live theme switch. */
export const theme = $state<{ kind: ThemeKind }>({ kind: currentKind() });

new MutationObserver(() => {
  theme.kind = currentKind();
}).observe(document.body, {
  attributes: true,
  attributeFilter: ["class"]
});

/** A VS Code theme variable's value as the browser resolved it, or the fallback when the theme has none. */
export function themeColor({ name, fallback }: { name: string; fallback: string }): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value === "" ? fallback : value;
}
