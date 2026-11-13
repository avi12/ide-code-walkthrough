// Agent text is untrusted: it becomes this small typed tree and Svelte renders the tree, so no HTML is ever injected.
import { lexer, type MarkedToken, type Token } from "marked";

export type Inline =
  | {
      readonly kind: "text";
      readonly text: string;
    }
  | {
      readonly kind: "strong" | "em" | "del";
      readonly children: readonly Inline[];
    }
  | {
      readonly kind: "code";
      readonly text: string;
    }
  | {
      readonly kind: "link";
      readonly href: string;
      readonly children: readonly Inline[];
    }
  | { readonly kind: "break" };

export type Block =
  | {
      readonly kind: "heading";
      readonly depth: number;
      readonly children: readonly Inline[];
    }
  | {
      readonly kind: "paragraph";
      readonly children: readonly Inline[];
    }
  | {
      readonly kind: "code";
      readonly text: string;
    }
  | {
      readonly kind: "mermaid";
      readonly source: string;
    }
  | {
      readonly kind: "list";
      readonly start: number | undefined;
      readonly items: readonly (readonly Block[])[];
    }
  | {
      readonly kind: "quote";
      readonly children: readonly Block[];
    }
  | {
      readonly kind: "table";
      readonly head: readonly (readonly Inline[])[];
      readonly rows: readonly (readonly (readonly Inline[])[])[];
    }
  | { readonly kind: "rule" };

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
      kind: "text",
      text: token.raw
    }
  ] satisfies readonly Inline[];
}

function rawBlock(token: Token) {
  return [
    {
      kind: "paragraph",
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
              kind: "text",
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
      const { tokens, text } = token;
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
          kind: "code",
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
                kind: "link",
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
          kind: "text",
          text: token.text
        }
      ] satisfies readonly Inline[];
    case "br":
      return [{ kind: "break" }] satisfies readonly Inline[];
    case "escape":
    case "text": {
      const { tokens, text } = token;
      return (
        tokens
          ? inlines({
              tokens,
              fallback: text
            })
          : [
              {
                kind: "text",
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
          kind: "heading",
          depth,
          children: inlines({
            tokens,
            fallback: text
          })
        }
      ] satisfies readonly Block[];
    }
    case "paragraph": {
      const { tokens, text } = token;
      return [
        {
          kind: "paragraph",
          children: inlines({
            tokens,
            fallback: text
          })
        }
      ] satisfies readonly Block[];
    }
    case "text": {
      const { tokens, text } = token;
      return [
        {
          kind: "paragraph",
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
              kind: "mermaid",
              source: text
            }
          : {
              kind: "code",
              text
            }
      ] satisfies readonly Block[];
    }
    case "list": {
      const { ordered, start, items } = token;
      return [
        {
          kind: "list",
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
          kind: "quote",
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
          kind: "table",
          head: header.map(cell),
          rows: rows.map(row => row.map(cell))
        }
      ] satisfies readonly Block[];
    }
    case "hr":
      return [{ kind: "rule" }] satisfies readonly Block[];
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
