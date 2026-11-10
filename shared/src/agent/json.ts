/** The parsed value, or undefined when `text` is not JSON. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function balancedEnd(text: string): number | undefined {
  let depth = 0;
  let isInString = false;
  let isEscaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charAt(index);
    if (isInString) {
      isEscaped = !isEscaped && char === "\\";
      isInString = isEscaped || char !== '"';
      continue;
    }
    if (char === '"') {
      isInString = true;
    } else if (char === "[" || char === "{") {
      depth += 1;
    } else if (char === "]" || char === "}") {
      depth -= 1;
      if (depth === 0) {
        return index + 1;
      }
    }
  }
  return undefined;
}

/** Skips text before the first of `openers` and ignores anything after the first JSON value. */
export function lenientFirstJson(content: string, openers: readonly string[]): unknown {
  const starts = openers.map((opener) => content.indexOf(opener)).filter((position) => position >= 0);
  if (starts.length === 0) {
    return undefined;
  }
  const rest = content.slice(Math.min(...starts));
  const end = balancedEnd(rest);
  return end === undefined ? undefined : parseJson(rest.slice(0, end));
}
