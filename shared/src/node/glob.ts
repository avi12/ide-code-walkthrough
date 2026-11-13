const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The regular expression for a Java-style glob: `*` and `?` stay in one segment, `**` crosses them, `{a,b}` alternates. */
export const globToRegExp = (glob: string): RegExp | undefined => {
  let source = "";
  let braceDepth = 0;
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob.charAt(index);
    if (char === "*") {
      const isDouble = glob.charAt(index + 1) === "*";
      source += isDouble ? ".*" : "[^/]*";
      index += isDouble ? 1 : 0;
    } else if (char === "?") {
      source += "[^/]";
    } else if (char === "{") {
      braceDepth += 1;
      source += "(?:";
    } else if (char === "}" && braceDepth > 0) {
      braceDepth -= 1;
      source += ")";
    } else if (char === "," && braceDepth > 0) {
      source += "|";
    } else if (char === "[") {
      const close = glob.indexOf("]", index + 1);
      if (close < 0) {
        return undefined;
      }

      const body = glob
        .slice(index + 1, close)
        .replace(/^!/, "^")
        .replaceAll("\\", "\\\\");
      source += `[${body}]`;
      index = close;
    } else if (char === "\\" && index + 1 < glob.length) {
      index += 1;
      source += escapeRegExp(glob.charAt(index));
    } else {
      source += escapeRegExp(char);
    }
  }

  if (braceDepth !== 0) {
    return undefined;
  }

  try {
    return new RegExp(`^${source}$`, process.platform === "win32" ? "i" : "");
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }

    throw error;
  }
};
