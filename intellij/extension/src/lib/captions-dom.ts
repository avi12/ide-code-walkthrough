import { CAPTION_LABEL } from "./captions.ts";

/*
 * Live's caption lines in Gemini's page: text that starts with "You:" or "Gemini:" inside the
 * captions-scroller element (as measured in the source project; Google's markup, so it can
 * change). Also turns each Hebrew line right to left, and lets Gemini's own text follow its
 * language's direction.
 */

const CAPTIONS_SCROLLER = "captions-scroller";
const CAPTIONS_TAG = CAPTIONS_SCROLLER.toUpperCase();
const FIRST_LETTER = /\p{L}/u;
const HEBREW_LETTER = /\p{Script=Hebrew}/u;

const ROUND_DIRECTION_CSS = `
  user-query :is(p, li, h1, h2, h3, h4, .query-text-line),
  .presented-response-container :is(p, li, h1, h2, h3, h4, td, th, blockquote),
  message-content :is(p, li, h1, h2, h3, h4, td, th, blockquote) {
    unicode-bidi: plaintext;
    text-align: start;
  }
`;

/** Every caption line element on the page, in document order. */
export function captionLines() {
  const lines: HTMLElement[] = [];
  if (!document.body) {
    return lines;
  }

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue ?? "";
    const parent = node.parentElement;
    const isOutsideCaptions = !CAPTION_LABEL.test(text) || !parent?.closest(CAPTIONS_SCROLLER);
    if (isOutsideCaptions || parent === null) {
      continue;
    }

    const isLabelAlone = !text.replace(CAPTION_LABEL, "").trim();
    const line = isLabelAlone ? parent.parentElement : parent;
    const isNewCaptionLine = line && line.tagName !== CAPTIONS_TAG && !lines.includes(line);
    if (isNewCaptionLine) {
      lines.push(line);
    }
  }
  return lines;
}

function directCaptions() {
  for (const line of captionLines()) {
    const rest = (line.textContent ?? "").replace(CAPTION_LABEL, "");
    const letter = FIRST_LETTER.exec(rest)?.[0];
    const isHebrew = letter && HEBREW_LETTER.test(letter);
    const direction = isHebrew ? "rtl" : "ltr";
    if (line.dir !== direction) {
      line.dir = direction;
    }
  }
}

/** Watches the page for caption changes; [onChange] runs after each batch of DOM mutations. */
export function watchCaptions(onChange: () => void) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(ROUND_DIRECTION_CSS);
  document.adoptedStyleSheets.push(sheet);
  function start() {
    return new MutationObserver(() => {
      directCaptions();
      onChange();
    }).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  if (document.body) {
    start();
    return;
  }

  document.addEventListener("DOMContentLoaded", start, { once: true });
}
