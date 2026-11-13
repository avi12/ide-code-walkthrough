// Agent text is untrusted: it becomes this small typed tree and Svelte renders the tree, so no HTML is ever injected.
import { lexer, type Token, type Tokens } from "marked";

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

export const isWebLink = (href: string): boolean => WEB_LINK.test(href);

function inlines(tokens: readonly Token[] | undefined, fallback: string): readonly Inline[] {
  if (!tokens || tokens.length === 0) {
    return fallback === ""
      ? []
      : [
          {
            kind: "text",
            text: fallback
          }
        ];
  }

  return tokens.flatMap(inline);
}

function inline(token: Token): readonly Inline[] {
  switch (token.type) {
    case "strong":
    case "em":
    case "del": {
      const { tokens, text } = token as Tokens.Strong;
      return [
        {
          kind: token.type,
          children: inlines(tokens, text)
        }
      ];
    }
    case "codespan":
      return [
        {
          kind: "code",
          text: (token as Tokens.Codespan).text
        }
      ];
    case "link": {
      const { href, tokens, text } = token as Tokens.Link;
      const children = inlines(tokens, text);
      return isWebLink(href)
        ? [
            {
              kind: "link",
              href,
              children
            }
          ]
        : children;
    }
    case "image":
      return [
        {
          kind: "text",
          text: (token as Tokens.Image).text
        }
      ];
    case "br":
      return [{ kind: "break" }];
    case "escape":
    case "text": {
      const { tokens, text } = token as Tokens.Text;
      return tokens
        ? inlines(tokens, text)
        : [
            {
              kind: "text",
              text
            }
          ];
    }
    default:
      return [
        {
          kind: "text",
          text: token.raw
        }
      ];
  }
}

function blocks(tokens: readonly Token[]): readonly Block[] {
  return tokens.flatMap(block);
}

function block(token: Token): readonly Block[] {
  switch (token.type) {
    case "heading": {
      const { depth, tokens, text } = token as Tokens.Heading;
      return [
        {
          kind: "heading",
          depth,
          children: inlines(tokens, text)
        }
      ];
    }
    case "paragraph": {
      const { tokens, text } = token as Tokens.Paragraph;
      return [
        {
          kind: "paragraph",
          children: inlines(tokens, text)
        }
      ];
    }
    case "text": {
      const { tokens, text } = token as Tokens.Text;
      return [
        {
          kind: "paragraph",
          children: inlines(tokens, text)
        }
      ];
    }
    case "code": {
      const { lang, text } = token as Tokens.Code;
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
      ];
    }
    case "list": {
      const { ordered, start, items } = token as Tokens.List;
      return [
        {
          kind: "list",
          start: ordered ? (start === "" ? 1 : start) : undefined,
          items: items.map(item => blocks(item.tokens))
        }
      ];
    }
    case "blockquote":
      return [
        {
          kind: "quote",
          children: blocks((token as Tokens.Blockquote).tokens)
        }
      ];
    case "table": {
      const { header, rows } = token as Tokens.Table;
      const cell = (value: Tokens.TableCell): readonly Inline[] => inlines(value.tokens, value.text);
      return [
        {
          kind: "table",
          head: header.map(cell),
          rows: rows.map(row => row.map(cell))
        }
      ];
    }
    case "hr":
      return [{ kind: "rule" }];
    case "space":
    case "def":
      return [];
    default:
      return [
        {
          kind: "paragraph",
          children: [
            {
              kind: "text",
              text: token.raw
            }
          ]
        }
      ];
  }
}

export function parseMarkdown(source: string): readonly Block[] {
  return blocks(
    lexer(source, {
      gfm: true,
      breaks: false
    })
  );
}
