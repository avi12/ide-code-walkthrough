// One 16px line glyph and colour per model or agent, found by what its name says; first match wins.
// The API agents scale their glyph down for a corner badge: a key (paid, sends code out) or a house (runs here).
export type BadgeName = "key" | "local";

export interface ModelIcon {
  readonly color: string;
  readonly glyph: string;
  readonly badge: BadgeName | undefined;
}

export const BADGES: Readonly<Record<BadgeName, string>> = {
  key: '<circle cx="10.4" cy="11.6" r="1.5"/><path d="M11.5 12.7l3 3M13.4 14.6l1.2-1.2"/>',
  local: '<path d="M9 12.6l3-2.8 3 2.8M10 12v3.2h4V12"/>'
};

interface IconRule {
  readonly pattern: RegExp;
  readonly color: string;
  readonly glyph: string;
  readonly badge?: BadgeName;
}

const SPARK = '<path d="M8 2v12M2 8h12M3.8 3.8l8.4 8.4M12.2 3.8l-8.4 8.4"/>';
const HEXAGON = '<path d="M8 2l5 3v6l-5 3-5-3V5z"/><circle cx="8" cy="8" r="1.6"/>';
const GEMINI = '<path d="M8 2c.4 3.6 2.4 5.6 6 6-3.6.4-5.6 2.4-6 6-.4-3.6-2.4-5.6-6-6 3.6-.4 5.6-2.4 6-6z"/>';
const LLAMA =
  '<path d="M9.5 2v2.5M11.5 2v2.5M12 14V6.5c0-1.2-.8-2-2-2H5C3.8 4.5 3 5.2 3 6.2S3.8 8 5 8h3v6"/><path d="M9 6.2h.01"/>';

const MODEL_ICONS: readonly IconRule[] = [
  {
    pattern: /^anthropic-api$/,
    color: "#d97757",
    badge: "key",
    glyph: SPARK
  },
  {
    pattern: /^openai-api$/,
    color: "#10a37f",
    badge: "key",
    glyph: HEXAGON
  },
  {
    pattern: /^gemini-api$/,
    color: "#6f7cf7",
    badge: "key",
    glyph: GEMINI
  },
  {
    pattern: /^meta-api$/,
    color: "#0a7cff",
    badge: "key",
    glyph:
      '<path d="M2 11c0-4 2-7 3.6-7S8 8 8 8s.8-4 2.4-4S14 7 14 11c0 1.4-.8 2-1.6 2-2 0-2.6-5-4.4-5S5.6 13 3.6 13C2.8 13 2 12.4 2 11z"/>'
  },
  {
    pattern: /^xai-api$/,
    color: "#9aa4b5",
    badge: "key",
    glyph: '<path d="M3 3l10 10M13 3l-10 10M11 13l2.2-2.2"/>'
  },
  {
    pattern: /^mistral-api$/,
    color: "#ff8205",
    badge: "key",
    glyph: '<path d="M2 3v10M2 3l3 3.5L8 3l3 3.5L14 3v10M8 7v6"/>'
  },
  {
    pattern: /^deepseek-api$/,
    color: "#4d6bfe",
    badge: "key",
    glyph:
      '<path d="M2 9c2-4 7-5 11-2-1-2-3-3-5-3-4 0-6 3-6 5zM13 7c0 4-3 6-6 6-2 0-4-1-4-3"/><circle cx="10.5" cy="7.5" r=".6"/>'
  },
  {
    pattern: /^groq-api$/,
    color: "#f55036",
    badge: "key",
    glyph: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5.5v5M5.5 8h5"/>'
  },
  {
    pattern: /^openrouter-api$/,
    color: "#8b7cf6",
    badge: "key",
    glyph: '<path d="M2 11h3c2 0 2-6 4.5-6H14M11.5 2.5L14 5l-2.5 2.5M2 5h3M9 11h5M11.5 8.5L14 11l-2.5 2.5"/>'
  },
  {
    pattern: /^ollama$/,
    color: "#d4a373",
    badge: "local",
    glyph: LLAMA
  },
  {
    pattern: /^lm-studio$/,
    color: "#3b9ae8",
    badge: "local",
    glyph: '<path d="M8 2l6 3-6 3-6-3zM2 8l6 3 6-3M2 11l6 3 6-3"/>'
  },
  {
    pattern: /^openai-compatible$/,
    color: "#2fb8d6",
    glyph: '<path d="M5.5 2v3M10.5 2v3M4 5h8v3a4 4 0 0 1-8 0zM8 12v2"/>'
  },
  {
    pattern: /opus/,
    color: "#e0a526",
    glyph: '<path d="M2 12l1-7 3.5 3L8 3l1.5 5L13 5l1 7z"/>'
  },
  {
    pattern: /sonnet/,
    color: "#d97757",
    glyph: '<path d="M13 2C8 3 5 6 4 12l-1 2M4 12c4 0 7-2 9-10M6 9h4"/>'
  },
  {
    pattern: /haiku/,
    color: "#4caf7d",
    glyph: '<path d="M3 13C3 7 7 3 13 3c0 6-4 10-10 10zM3 13l6-6"/>'
  },
  {
    pattern: /gpt.*codex/,
    color: "#0ea5a5",
    glyph: '<path d="M8 2l5 3v6l-5 3-5-3V5zM6.6 6.4L5 8l1.6 1.6M9.4 6.4L11 8 9.4 9.6"/>'
  },
  {
    pattern: /gpt|^o\d/,
    color: "#10a37f",
    glyph: HEXAGON
  },
  {
    pattern: /llama/,
    color: "#d4a373",
    glyph: LLAMA
  },
  {
    pattern: /flash/,
    color: "#f5a60b",
    glyph: '<path d="M9 2L4 9h4l-1 5 5-7H8z"/>'
  },
  {
    pattern: /gemini/,
    color: "#6f7cf7",
    glyph: GEMINI
  },
  {
    pattern: /^claude$/,
    color: "#d97757",
    glyph: SPARK
  },
  {
    pattern: /^codex$/,
    color: "#10a37f",
    glyph: '<rect x="2" y="3" width="12" height="10" rx="2"/><path d="M5 7l2 1.5L5 10M8.5 10.5H11"/>'
  },
  {
    pattern: /^opencode$/,
    color: "#8a94a6",
    glyph: '<path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5M9 3L7 13"/>'
  },
  {
    pattern: /microsoft/,
    color: "#2f8bff",
    glyph: '<path d="M2 3h5v5H2zM9 3h5v5H9zM2 10h5v3H2zM9 10h5v3H9z"/>'
  },
  {
    pattern: /^copilot$/,
    color: "#a371f7",
    glyph: '<rect x="2" y="5" width="12" height="6" rx="3"/><path d="M5.5 7.5v1M10.5 7.5v1"/>'
  },
  {
    pattern: /auto/,
    color: "#e05fb0",
    glyph: '<path d="M3 13L11 5M10 2v3M13 4h-3M13 8h-2M6 2v2"/>'
  }
];

const DEFAULT_MODEL_ICON: ModelIcon = {
  color: "#8a94a6",
  glyph: '<path d="M3 5h10M3 11h10"/><circle cx="6" cy="5" r="1.6"/><circle cx="10" cy="11" r="1.6"/>',
  badge: undefined
};

export function modelIconFor(name: string) {
  const lowered = name.toLowerCase();
  const rule = MODEL_ICONS.find(({ pattern }) => pattern.test(lowered));
  return (
    rule
      ? {
          color: rule.color,
          glyph: rule.glyph,
          badge: rule.badge
        }
      : DEFAULT_MODEL_ICON
  ) satisfies ModelIcon;
}

/** Effort levels read as rising signal bars, cooler to hotter. */
export const EFFORT_BARS: Readonly<Record<string, number>> = {
  "": 0,
  low: 1,
  medium: 2,
  high: 3,
  xhigh: 4,
  max: 5
};
export const BAR_HEIGHTS: readonly number[] = [4, 6, 8, 10, 12];
const EFFORT_COLORS: Readonly<Record<string, string>> = {
  "": "var(--vscode-descriptionForeground)",
  low: "var(--vscode-charts-green)",
  medium: "var(--vscode-charts-blue)",
  high: "var(--vscode-charts-yellow)",
  xhigh: "var(--vscode-charts-orange)",
  max: "var(--vscode-charts-red)"
};

export function effortColor(id: string) {
  return EFFORT_COLORS[id] ?? EFFORT_COLORS[""] ?? "currentColor";
}
export function effortBars(id: string) {
  return EFFORT_BARS[id] ?? 0;
}
