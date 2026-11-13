export type ThemeKind = "light" | "dark" | "high-contrast";

function currentKind() {
  const { classList } = document.body;
  const isHighContrast = classList.contains("vscode-high-contrast") || classList.contains("vscode-high-contrast-light");
  if (isHighContrast) {
    return "high-contrast" satisfies ThemeKind;
  }

  return (classList.contains("vscode-light") ? "light" : "dark") satisfies ThemeKind;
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
export function themeColor({ name, fallback }: { name: string; fallback: string }) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value === "" ? fallback : value;
}
