/** The parsed value, or undefined when `text` is not JSON. */
export function parseJson(text: string) {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return undefined;
  }
}

/**
 * Walks JSON that may be loose or cut off, telling what is inside a string, where a bracket opens and closes nothing.
 * @yields each character with its place
 */
export function* jsonCharacters(text: string) {
  let isInString = false;
  let isEscaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charAt(index);
    const isQuote = char === '"' && !isEscaped;
    if (isQuote) {
      isInString = !isInString;
    }

    isEscaped = isInString && char === "\\" && !isEscaped;
    yield {
      char,
      index,
      isInString
    };
  }
}

/** The text of the first JSON value that one of `openers` starts, without what surrounds it; undefined when it is cut off. */
export function firstJsonText({ content, openers }: { content: string; openers: readonly string[] }) {
  const starts = openers.map(opener => content.indexOf(opener)).filter(position => position >= 0);
  if (starts.length === 0) {
    return undefined;
  }

  const rest = content.slice(Math.min(...starts));
  let depth = 0;
  for (const { char, index, isInString } of jsonCharacters(rest)) {
    if (isInString) {
      continue;
    }

    if (char === "[" || char === "{") {
      depth += 1;
    } else if (char === "]" || char === "}") {
      depth -= 1;

      if (depth === 0) {
        return rest.slice(0, index + 1);
      }
    }
  }
  return undefined;
}
