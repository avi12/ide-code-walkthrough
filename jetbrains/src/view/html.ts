import {
  type Block,
  BlockKind,
  type Inline,
  InlineKind,
  isWebLink,
  parseMarkdown
} from "@ide-code-walkthrough/shared/page/markdown/markdown.ts";
// Agent text is untrusted: it becomes the typed Markdown tree first, and only these tags are ever written from it.
import type { SubtitleSpan } from "@ide-code-walkthrough/shared/protocol";

const ENTITIES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;"
};

/** Text made safe to put in the IDE's HTML panes. */
function escapeHtml(text: string) {
  return text.replace(/[&<>"]/g, character => ENTITIES[character] ?? character);
}

function page(body: string) {
  return `<html><body>${body}</body></html>`;
}

function inlineHtml(inline: Inline) {
  switch (inline.kind) {
    case InlineKind.TEXT:
      return escapeHtml(inline.text);
    case InlineKind.CODE:
      return `<code>${escapeHtml(inline.text)}</code>`;
    case InlineKind.BREAK:
      return "<br>";
    case InlineKind.STRONG:
      return `<b>${inlinesHtml(inline.children)}</b>`;
    case InlineKind.EM:
      return `<i>${inlinesHtml(inline.children)}</i>`;
    case InlineKind.DEL:
      return `<strike>${inlinesHtml(inline.children)}</strike>`;
    case InlineKind.LINK: {
      const label = inlinesHtml(inline.children);
      return isWebLink(inline.href) ? `<a href="${escapeHtml(inline.href)}">${label}</a>` : label;
    }
  }
}

function inlinesHtml(inlines: readonly Inline[]) {
  const html: string = inlines.map(inlineHtml).join("");
  return html;
}

function rowHtml({ cells, tag }: { cells: readonly (readonly Inline[])[]; tag: "th" | "td" }) {
  return `<tr>${cells.map(cell => `<${tag}>${inlinesHtml(cell)}</${tag}>`).join("")}</tr>`;
}

function blockHtml(block: Block) {
  switch (block.kind) {
    case BlockKind.HEADING:
      return `<h${block.depth}>${inlinesHtml(block.children)}</h${block.depth}>`;
    case BlockKind.PARAGRAPH:
      return `<p>${inlinesHtml(block.children)}</p>`;
    case BlockKind.CODE:
      return `<pre>${escapeHtml(block.text)}</pre>`;
    // A diagram inside prose shows as its source; a step's own diagram is drawn by the step card
    case BlockKind.MERMAID:
      return `<pre>${escapeHtml(block.source)}</pre>`;
    case BlockKind.RULE:
      return "<hr>";
    case BlockKind.QUOTE:
      return `<blockquote>${blocksHtml(block.children)}</blockquote>`;
    case BlockKind.LIST: {
      const items = block.items.map(item => `<li>${blocksHtml(item)}</li>`).join("");
      return block.start === undefined ? `<ul>${items}</ul>` : `<ol start="${block.start}">${items}</ol>`;
    }
    case BlockKind.TABLE: {
      const head = rowHtml({
        cells: block.head,
        tag: "th"
      });
      const rows = block.rows.map(cells =>
        rowHtml({
          cells,
          tag: "td"
        })
      );
      return `<table border="1" cellspacing="0" cellpadding="3">${head}${rows.join("")}</table>`;
    }
  }
}

function blocksHtml(blocks: readonly Block[]) {
  const html: string = blocks.map(blockHtml).join("");
  return html;
}

// The IDE's text pane gives a paragraph no space of its own, so one block would run into the next
const BLOCK_GAP_PIXELS = 8;

/** Markdown as the page an HTML pane shows. */
export function markdownHtml(source: string) {
  const [first = "", ...rest] = parseMarkdown(source).map(blockHtml);
  const spaced = rest.map(block => `<div style="margin-top: ${BLOCK_GAP_PIXELS}px">${block}</div>`);
  return page([first, ...spaced].join(""));
}

/** Plain text as typed: its line breaks kept, nothing in it read as markup. */
export function textHtml(text: string) {
  return page(escapeHtml(text).replaceAll("\n", "<br>"));
}

/** A heading in bold. */
export function titleHtml(text: string) {
  return page(`<b>${escapeHtml(text)}</b>`);
}

/** The gray of the words already said, which reads on both themes. */
const SAID_WORD_COLOR = "#808080";

/** A fill like a primary button's, which reads on both themes; unlike bold, it moves none of the words after it. */
const SPOKEN_WORD_STYLE = "background-color: #2f66d8; color: #ffffff";

/** The narration's words: the spoken one lit, the ones before it dimmed. */
export function subtitlesHtml({ spans, currentWord }: { spans: readonly SubtitleSpan[]; currentWord: number }) {
  const words = spans.map(({ text, word }) => {
    const escaped = escapeHtml(text);
    if (word < 0) {
      return escaped;
    }

    if (word === currentWord) {
      return `<span style="${SPOKEN_WORD_STYLE}">${escaped}</span>`;
    }

    return word < currentWord ? `<font color="${SAID_WORD_COLOR}">${escaped}</font>` : escaped;
  });
  // The spans between the words hold the text's own spaces and punctuation, so nothing goes between them
  return page(words.join(""));
}
