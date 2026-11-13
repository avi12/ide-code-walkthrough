import { createSerialQueue } from "./serial-queue.ts";
import { themeColor, type ThemeKind } from "./theme.svelte.ts";

// Mermaid is large, so it loads only when a diagram is on the page, and it renders one diagram at a time in the
// order asked: concurrent renders share its scratch elements and could finish out of order.
const enqueue = createSerialQueue();
let diagramCount = 0;

function loadMermaid() {
  return import("mermaid").then(module => module.default);
}

function themeVariables() {
  function color(name: string, fallback: string) {
    return themeColor({
      name,
      fallback
    });
  }
  return {
    fontFamily: color("--vscode-font-family", "sans-serif"),
    background: "transparent",
    primaryColor: color("--vscode-editorWidget-background", "#252526"),
    primaryTextColor: color("--vscode-foreground", "#cccccc"),
    primaryBorderColor: color("--vscode-textLink-foreground", "#3794ff"),
    lineColor: color("--vscode-descriptionForeground", "#9d9d9d"),
    secondaryColor: color("--vscode-list-hoverBackground", "#2a2d2e"),
    tertiaryColor: color("--vscode-editor-background", "#1e1e1e"),
    noteBkgColor: color("--vscode-textCodeBlock-background", "#2a2a2a"),
    noteTextColor: color("--vscode-foreground", "#cccccc")
  } satisfies Record<string, string>;
}

/** The SVG for a diagram source; rejects with Mermaid's own message when the source does not parse. */
export function renderDiagram({ source, kind }: { source: string; kind: ThemeKind }) {
  return enqueue(async () => {
    const mermaid = await loadMermaid();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      darkMode: kind !== "light",
      themeVariables: themeVariables()
    });
    diagramCount += 1;
    const { svg } = await mermaid.render(`diagram-${diagramCount}`, source);
    return svg;
  });
}
