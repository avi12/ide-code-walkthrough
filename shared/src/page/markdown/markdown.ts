// Agent text is untrusted: it becomes this small typed tree and Svelte renders the tree, so no HTML is ever injected.
import { lexer, type MarkedToken, type Token, type Tokens } from "marked";

export const InlineKind = {
  TEXT: "text",
  STRONG: "strong",
  EM: "em",
  DEL: "del",
  CODE: "code",
  LINK: "link",
  BREAK: "break"
} as const;

export type Inline =
  | {
      readonly kind: typeof InlineKind.TEXT;
      readonly text: string;
    }
  | {
      readonly kind: typeof InlineKind.STRONG | typeof InlineKind.EM | typeof InlineKind.DEL;
      readonly children: readonly Inline[];
    }
  | {
      readonly kind: typeof InlineKind.CODE;
      readonly text: string;
    }
  | {
      readonly kind: typeof InlineKind.LINK;
      readonly href: string;
      readonly children: readonly Inline[];
    }
  | { readonly kind: typeof InlineKind.BREAK };

export const BlockKind = {
  HEADING: "heading",
  PARAGRAPH: "paragraph",
  CODE: "code",
  MERMAID: "mermaid",
  LIST: "list",
  QUOTE: "quote",
  TABLE: "table",
  RULE: "rule"
} as const;

export type Block =
  | {
      readonly kind: typeof BlockKind.HEADING;
      readonly depth: number;
      readonly children: readonly Inline[];
    }
  | {
      readonly kind: typeof BlockKind.PARAGRAPH;
      readonly children: readonly Inline[];
    }
  | {
      readonly kind: typeof BlockKind.CODE;
      readonly text: string;
    }
  | {
      readonly kind: typeof BlockKind.MERMAID;
      readonly source: string;
    }
  | {
      readonly kind: typeof BlockKind.LIST;
      readonly start: number | undefined;
      readonly items: readonly (readonly Block[])[];
    }
  | {
      readonly kind: typeof BlockKind.QUOTE;
      readonly children: readonly Block[];
    }
  | {
      readonly kind: typeof BlockKind.TABLE;
      readonly head: readonly (readonly Inline[])[];
      readonly rows: readonly (readonly (readonly Inline[])[])[];
    }
  | { readonly kind: typeof BlockKind.RULE };

const WEB_LINK = /^https?:\/\//i;

export function isWebLink(href: string) {
  return WEB_LINK.test(href);
}

const MARKED_TOKEN_TYPES = new Set([
  "blockquote",
  "br",
  "checkbox",
  "code",
  "codespan",
  "def",
  "del",
  "em",
  "escape",
  "heading",
  "hr",
  "html",
  "image",
  "link",
  "list",
  "list_item",
  "paragraph",
  "space",
  "strong",
  "table",
  "tag",
  "text"
]);

function isMarkedToken(token: Token): token is MarkedToken {
  return MARKED_TOKEN_TYPES.has(token.type);
}

function rawInline(token: Token) {
  return {
    kind: InlineKind.TEXT,
    text: token.raw
  } satisfies Inline;
}

/** What a token's text holds: its own tokens, or the plain text where the lexer made none. */
function inlines({ tokens, text }: { readonly tokens?: readonly Token[] | undefined; readonly text: string }) {
  const plain: readonly Inline[] =
    text === ""
      ? []
      : [
          {
            kind: InlineKind.TEXT,
            text
          }
        ];
  const parsed: readonly Inline[] = tokens?.length ? tokens.flatMap<Inline>(inline) : plain;
  return parsed;
}

function inline(token: Token) {
  return isMarkedToken(token) ? markedInline(token) : rawInline(token);
}

function markedInline(token: MarkedToken) {
  switch (token.type) {
    case "strong":
    case "em":
    case "del":
      return {
        kind: token.type,
        children: inlines(token)
      } satisfies Inline;
    case "codespan":
      return {
        kind: InlineKind.CODE,
        text: token.text
      } satisfies Inline;
    case "link": {
      const { href } = token;
      const children = inlines(token);
      return isWebLink(href)
        ? ({
            kind: InlineKind.LINK,
            href,
            children
          } satisfies Inline)
        : children;
    }
    case "image":
      return {
        kind: InlineKind.TEXT,
        text: token.text
      } satisfies Inline;
    case "br":
      return { kind: InlineKind.BREAK } satisfies Inline;
    case "escape":
    case "text":
      return inlines(token);
    default:
      return rawInline(token);
  }
}

function blocks(tokens: readonly Token[]) {
  const parsed: readonly Block[] = tokens.flatMap<Block>(block);
  return parsed;
}

function listStart({ ordered, start }: Tokens.List) {
  if (!ordered) {
    return undefined;
  }

  return start === "" ? 1 : start;
}

function rawBlock(token: Token) {
  return {
    kind: BlockKind.PARAGRAPH,
    children: [rawInline(token)]
  } satisfies Block;
}

function block(token: Token) {
  return isMarkedToken(token) ? markedBlock(token) : rawBlock(token);
}

function markedBlock(token: MarkedToken) {
  switch (token.type) {
    case "heading":
      return {
        kind: BlockKind.HEADING,
        depth: token.depth,
        children: inlines(token)
      } satisfies Block;
    case "paragraph":
    case "text":
      return {
        kind: BlockKind.PARAGRAPH,
        children: inlines(token)
      } satisfies Block;
    case "code": {
      const { lang, text } = token;
      const isMermaid = lang?.trim().split(/\s/)[0]?.toLowerCase() === "mermaid";
      return (
        isMermaid
          ? {
              kind: BlockKind.MERMAID,
              source: text
            }
          : {
              kind: BlockKind.CODE,
              text
            }
      ) satisfies Block;
    }
    case "list":
      return {
        kind: BlockKind.LIST,
        start: listStart(token),
        items: token.items.map(item => blocks(item.tokens))
      } satisfies Block;
    case "blockquote":
      return {
        kind: BlockKind.QUOTE,
        children: blocks(token.tokens)
      } satisfies Block;
    case "table":
      return {
        kind: BlockKind.TABLE,
        head: token.header.map(inlines),
        rows: token.rows.map(row => row.map(inlines))
      } satisfies Block;
    case "hr":
      return { kind: BlockKind.RULE } satisfies Block;
    case "space":
    case "def":
      return [];
    default:
      return rawBlock(token);
  }
}

export function parseMarkdown(source: string) {
  return blocks(
    lexer(source, {
      gfm: true,
      breaks: false
    })
  );
}
