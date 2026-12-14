// Stand-ins for the variables VS Code injects, so the pages can be looked at outside it (Dark+, Light+, High Contrast).
import { z } from "zod";

const HarnessTheme = {
  DARK: "dark",
  LIGHT: "light",
  HIGH_CONTRAST: "hc"
} as const;
const harnessThemeSchema = z.enum(HarnessTheme);
type HarnessTheme = z.infer<typeof harnessThemeSchema>;

const COMMON: Readonly<Record<string, string>> = {
  "--vscode-font-family": "'Segoe UI', system-ui, sans-serif",
  "--vscode-font-size": "13px",
  "--vscode-editor-font-family": "Consolas, 'Courier New', monospace",
  "--vscode-editor-font-size": "14px"
};

const DARK: Readonly<Record<string, string>> = {
  "--vscode-foreground": "#cccccc",
  "--vscode-descriptionForeground": "#9d9d9d",
  "--vscode-editor-background": "#1f1f1f",
  "--vscode-sideBar-background": "#181818",
  "--vscode-panel-border": "#2b2b2b",
  "--vscode-widget-border": "#313131",
  "--vscode-button-background": "#0078d4",
  "--vscode-button-foreground": "#ffffff",
  "--vscode-button-hoverBackground": "#026ec1",
  "--vscode-focusBorder": "#0078d4",
  "--vscode-textLink-foreground": "#4daafc",
  "--vscode-input-background": "#313131",
  "--vscode-input-foreground": "#cccccc",
  "--vscode-input-border": "#3c3c3c",
  "--vscode-input-placeholderForeground": "#989898",
  "--vscode-list-hoverBackground": "#2a2d2e",
  "--vscode-list-activeSelectionBackground": "#04395e",
  "--vscode-list-activeSelectionForeground": "#ffffff",
  "--vscode-textCodeBlock-background": "#2b2b2b",
  "--vscode-errorForeground": "#f85149",
  "--vscode-menu-background": "#1f1f1f",
  "--vscode-menu-foreground": "#cccccc",
  "--vscode-menu-border": "#454545",
  "--vscode-widget-shadow": "#0000005c",
  "--vscode-editorWidget-background": "#202020",
  "--vscode-editor-findMatchHighlightBackground": "#ea5c0055",
  "--vscode-charts-blue": "#3794ff",
  "--vscode-charts-purple": "#b180d7",
  "--vscode-charts-green": "#89d185",
  "--vscode-charts-orange": "#d18616",
  "--vscode-charts-yellow": "#cca700",
  "--vscode-charts-red": "#f14c4c"
};

const LIGHT: Readonly<Record<string, string>> = {
  "--vscode-foreground": "#3b3b3b",
  "--vscode-descriptionForeground": "#717171",
  "--vscode-editor-background": "#ffffff",
  "--vscode-sideBar-background": "#f8f8f8",
  "--vscode-panel-border": "#e5e5e5",
  "--vscode-widget-border": "#c8c8c8",
  "--vscode-button-background": "#005fb8",
  "--vscode-button-foreground": "#ffffff",
  "--vscode-button-hoverBackground": "#0258a8",
  "--vscode-focusBorder": "#005fb8",
  "--vscode-textLink-foreground": "#005fb8",
  "--vscode-input-background": "#ffffff",
  "--vscode-input-foreground": "#3b3b3b",
  "--vscode-input-border": "#cecece",
  "--vscode-input-placeholderForeground": "#767676",
  "--vscode-list-hoverBackground": "#f2f2f2",
  "--vscode-list-activeSelectionBackground": "#e4e6f1",
  "--vscode-list-activeSelectionForeground": "#000000",
  "--vscode-textCodeBlock-background": "#f0f0f0",
  "--vscode-errorForeground": "#f85149",
  "--vscode-menu-background": "#ffffff",
  "--vscode-menu-foreground": "#3b3b3b",
  "--vscode-menu-border": "#cecece",
  "--vscode-widget-shadow": "#00000029",
  "--vscode-editorWidget-background": "#f8f8f8",
  "--vscode-editor-findMatchHighlightBackground": "#ea5c0055",
  "--vscode-charts-blue": "#1a85ff",
  "--vscode-charts-purple": "#652d90",
  "--vscode-charts-green": "#388a34",
  "--vscode-charts-orange": "#d18616",
  "--vscode-charts-yellow": "#bf8803",
  "--vscode-charts-red": "#e51400"
};

const HIGH_CONTRAST: Readonly<Record<string, string>> = {
  ...DARK,
  "--vscode-foreground": "#ffffff",
  "--vscode-descriptionForeground": "#ffffffb3",
  "--vscode-editor-background": "#000000",
  "--vscode-sideBar-background": "#000000",
  "--vscode-contrastBorder": "#6fc3df",
  "--vscode-contrastActiveBorder": "#f38518",
  "--vscode-button-background": "#000000",
  "--vscode-button-border": "#6fc3df",
  "--vscode-input-background": "#000000",
  "--vscode-input-border": "#6fc3df",
  "--vscode-list-hoverBackground": "#00000000",
  "--vscode-list-activeSelectionBackground": "#000000",
  "--vscode-textCodeBlock-background": "#000000",
  "--vscode-menu-background": "#000000",
  "--vscode-menu-border": "#6fc3df",
  "--vscode-editorWidget-background": "#000000",
  "--vscode-focusBorder": "#f38518",
  "--vscode-textLink-foreground": "#21a6ff"
};

const BODY_CLASS: Readonly<Record<HarnessTheme, string>> = {
  dark: "vscode-dark",
  light: "vscode-light",
  hc: "vscode-high-contrast"
};

const VARIABLES: Readonly<Record<HarnessTheme, Readonly<Record<string, string>>>> = {
  dark: DARK,
  light: LIGHT,
  hc: HIGH_CONTRAST
};

export function applyTheme(theme: HarnessTheme) {
  const root = document.documentElement;
  for (const [name, value] of Object.entries({
    ...COMMON,
    ...VARIABLES[theme]
  })) {
    root.style.setProperty(name, value);
  }
  document.body.className = BODY_CLASS[theme];
}

export function themeFromQuery(value: string | null) {
  return harnessThemeSchema.catch(HarnessTheme.DARK).parse(value);
}
