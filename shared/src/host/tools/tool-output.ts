// How a tool's answer is cut down to what the model is shown.
import type { ToolLimits } from "@/shared/src/node/index.ts";

export function footer({ isShown, text }: { isShown: boolean; text: string }) {
  return isShown ? `\n${text}` : "";
}

export function cap({ text, limits }: { text: string; limits: ToolLimits }) {
  const max = limits.maxResultLength;
  return (
    text.slice(0, max) +
    footer({
      isShown: text.length > max,
      text: `… (cut to ${max} characters)`
    })
  );
}

export function clip({ line, limits }: { line: string; limits: ToolLimits }) {
  const max = limits.maxLineLength;
  return line.length > max ? `${line.slice(0, max)}…` : line;
}
