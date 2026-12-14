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
  return [
    {
      kind: InlineKind.TEXT,
      text: token.raw
    }
  ] satisfies readonly Inline[];
}

function rawBlock(token: Token) {
  return [
    {
      kind: BlockKind.PARAGRAPH,
      children: rawInline(token)
    }
  ] satisfies readonly Block[];
}

function inlines({ tokens, fallback }: { tokens: readonly Token[] | undefined; fallback: string }) {
  if (!tokens || tokens.length === 0) {
    return (
      fallback === ""
        ? []
        : [
            {
              kind: InlineKind.TEXT,
              text: fallback
            }
          ]
    ) satisfies readonly Inline[];
  }

  const parsed: Inline[] = tokens.flatMap(inline);
  return parsed;
}

function inline(token: Token) {
  return isMarkedToken(token) ? markedInline(token) : rawInline(token);
}

function markedInline(token: MarkedToken) {
  switch (token.type) {
    case "strong":
    case "em":
    case "del": {
      const { text } = token;
      const tokens = "tokens" in token ? token.tokens : undefined;
      return [
        {
          kind: token.type,
          children: inlines({
            tokens,
            fallback: text
          })
        }
      ] satisfies readonly Inline[];
    }
    case "codespan":
      return [
        {
          kind: InlineKind.CODE,
          text: token.text
        }
      ] satisfies readonly Inline[];
    case "link": {
      const { href, tokens, text } = token;
      const children = inlines({
        tokens,
        fallback: text
      });
      return (
        isWebLink(href)
          ? [
              {
                kind: InlineKind.LINK,
                href,
                children
              }
            ]
          : children
      ) satisfies readonly Inline[];
    }
    case "image":
      return [
        {
          kind: InlineKind.TEXT,
          text: token.text
        }
      ] satisfies readonly Inline[];
    case "br":
      return [{ kind: InlineKind.BREAK }] satisfies readonly Inline[];
    case "escape":
    case "text": {
      const { text } = token;
      const tokens = "tokens" in token ? token.tokens : undefined;
      return (
        tokens
          ? inlines({
              tokens,
              fallback: text
            })
          : [
              {
                kind: InlineKind.TEXT,
                text
              }
            ]
      ) satisfies readonly Inline[];
    }
    default:
      return rawInline(token);
  }
}

function blocks(tokens: readonly Token[]) {
  const parsed: Block[] = tokens.flatMap<Block>(block);
  return parsed;
}

function listStart({ isOrdered, start }: { isOrdered: boolean; start: number | "" }) {
  if (!isOrdered) {
    return undefined;
  }

  return start === "" ? 1 : start;
}

function block(token: Token) {
  return isMarkedToken(token) ? markedBlock(token) : rawBlock(token);
}

function markedBlock(token: MarkedToken) {
  switch (token.type) {
    case "heading": {
      const { depth, tokens, text } = token;
      return [
        {
          kind: BlockKind.HEADING,
          depth,
          children: inlines({
            tokens,
            fallback: text
          })
        }
      ] satisfies readonly Block[];
    }
    case "paragraph": {
      const { text } = token;
      const tokens = "tokens" in token ? token.tokens : undefined;
      return [
        {
          kind: BlockKind.PARAGRAPH,
          children: inlines({
            tokens,
            fallback: text
          })
        }
      ] satisfies readonly Block[];
    }
    case "text": {
      const { text } = token;
      const tokens = "tokens" in token ? token.tokens : undefined;
      return [
        {
          kind: BlockKind.PARAGRAPH,
          children: inlines({
            tokens,
            fallback: text
          })
        }
      ] satisfies readonly Block[];
    }
    case "code": {
      const { lang, text } = token;
      const isMermaid = lang?.trim().split(/\s/)[0]?.toLowerCase() === "mermaid";
      return [
        isMermaid
          ? {
              kind: BlockKind.MERMAID,
              source: text
            }
          : {
              kind: BlockKind.CODE,
              text
            }
      ] satisfies readonly Block[];
    }
    case "list": {
      const { ordered, start, items } = token;
      return [
        {
          kind: BlockKind.LIST,
          start: listStart({
            isOrdered: ordered,
            start
          }),
          items: items.map(item => blocks(item.tokens))
        }
      ] satisfies readonly Block[];
    }
    case "blockquote":
      return [
        {
          kind: BlockKind.QUOTE,
          children: blocks(token.tokens)
        }
      ] satisfies readonly Block[];
    case "table": {
      const { header, rows } = token;
      function cell(value: Tokens.TableCell) {
        return inlines({
          tokens: value.tokens,
          fallback: value.text
        });
      }
      return [
        {
          kind: BlockKind.TABLE,
          head: header.map(cell),
          rows: rows.map(row => row.map(cell))
        }
      ] satisfies readonly Block[];
    }
    case "hr":
      return [{ kind: BlockKind.RULE }] satisfies readonly Block[];
    case "space":
    case "def":
      return [] satisfies readonly Block[];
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
