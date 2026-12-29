const STRONG_RTL = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/u;
const STRONG_LTR = /[A-Za-z\u00C0-\u02AF\u0370-\u1FFF\u2C00-\uA4FF]/u;

/**
 * The base direction of `text`, as the web's `dir="auto"` decides it: from the first strongly directional character,
 * so a line that opens with a Hebrew or Arabic letter reads right to left, and anything else reads left to right.
 * Neutral characters such as digits, spaces and punctuation are skipped until a strong one is found.
 */
export function directionOfText(text: string) {
  for (const character of text) {
    if (STRONG_RTL.test(character)) {
      return "rtl";
    }

    if (STRONG_LTR.test(character)) {
      return "ltr";
    }
  }

  return "ltr";
}
