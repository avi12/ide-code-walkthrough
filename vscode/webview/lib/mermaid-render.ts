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
  function color({ name, fallback }: { name: string; fallback: string }) {
    return themeColor({
      name,
      fallback
    });
  }
  return {
    fontFamily: color({
      name: "--vscode-font-family",
      fallback: "sans-serif"
    }),
    background: "transparent",
    primaryColor: color({
      name: "--vscode-editorWidget-background",
      fallback: "#252526"
    }),
    primaryTextColor: color({
      name: "--vscode-foreground",
      fallback: "#cccccc"
    }),
    primaryBorderColor: color({
      name: "--vscode-textLink-foreground",
      fallback: "#3794ff"
    }),
    lineColor: color({
      name: "--vscode-descriptionForeground",
      fallback: "#9d9d9d"
    }),
    secondaryColor: color({
      name: "--vscode-list-hoverBackground",
      fallback: "#2a2d2e"
    }),
    tertiaryColor: color({
      name: "--vscode-editor-background",
      fallback: "#1e1e1e"
    }),
    noteBkgColor: color({
      name: "--vscode-textCodeBlock-background",
      fallback: "#2a2a2a"
    }),
    noteTextColor: color({
      name: "--vscode-foreground",
      fallback: "#cccccc"
    })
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
