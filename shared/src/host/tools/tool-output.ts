// How a tool's answer is cut down to what the model is shown.
import { DEFAULT_TOOL_LIMITS } from "@/shared/src/node/project-scope.ts";

export function footer({ isShown, text }: { isShown: boolean; text: string }) {
  return isShown ? `\n${text}` : "";
}

export function cap(text: string) {
  const max = DEFAULT_TOOL_LIMITS.maxResultLength;
  return (
    text.slice(0, max) +
    footer({
      isShown: text.length > max,
      text: `… (cut to ${max} characters)`
    })
  );
}

export function clip(line: string) {
  const max = DEFAULT_TOOL_LIMITS.maxLineLength;
  return line.length > max ? `${line.slice(0, max)}…` : line;
}
