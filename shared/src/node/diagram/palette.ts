import { z } from "zod";

import { createGuard } from "@/shared/src/guard.ts";

/** A colour as the renderer reads it: `#rrggbb`, with no alpha. */
export const hexColorSchema = z.templateLiteral(["#", z.string()]);
export type HexColor = z.infer<typeof hexColorSchema>;

/**
 * The colours one diagram is drawn in. The keys are those of the renderer's request, so the Rust `Palette`
 * (`shared/native/src/palette.rs`) and this type name the same seven colours.
 */
export interface DiagramPalette {
  /** The ground the diagram sits on. */
  readonly background: HexColor;
  /** The text of nodes, labels and notes. */
  readonly text: HexColor;
  /** The fill of a node or an actor. */
  readonly node: HexColor;
  /** The outline of a node, a group and a note. */
  readonly border: HexColor;
  /** Edges, arrowheads and lifelines. */
  readonly line: HexColor;
  /** The fill of a group, an activation and a second kind of node. */
  readonly secondary: HexColor;
  /** The fill of a note. */
  readonly note: HexColor;
}

/** The two looks of an IDE theme. */
export const DiagramLook = {
  DARK: "dark",
  LIGHT: "light"
} as const;
export type DiagramLook = (typeof DiagramLook)[keyof typeof DiagramLook];

/** For a host that cannot read its theme's colours, only whether it is dark: VS Code's editor colours. */
export const FIXED_PALETTES = {
  [DiagramLook.DARK]: {
    background: "#1e1e1e",
    text: "#cccccc",
    node: "#252526",
    border: "#3794ff",
    line: "#9d9d9d",
    secondary: "#2a2d2e",
    note: "#3a3d41"
  },
  [DiagramLook.LIGHT]: {
    background: "#ffffff",
    text: "#3b3b3b",
    node: "#f3f3f3",
    border: "#0066bf",
    line: "#616161",
    secondary: "#e8e8e8",
    note: "#fff4c2"
  }
} as const satisfies Record<DiagramLook, DiagramPalette>;

const HEX_COLOR = /^#[\da-f]{6}$/iu;
const OPAQUE_LENGTH = 7;

const isHexColor = createGuard(hexColorSchema.refine(value => HEX_COLOR.test(value)));

/** A `#rrggbb` or `#rrggbbaa` colour without its alpha, or the fallback when the text is no hex colour. */
export function opaqueColor({ color, fallback }: { color: string; fallback: HexColor }) {
  const opaque = color.slice(0, OPAQUE_LENGTH);
  return (isHexColor(opaque) ? opaque : fallback) satisfies HexColor;
}
