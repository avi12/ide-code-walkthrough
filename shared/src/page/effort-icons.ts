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
