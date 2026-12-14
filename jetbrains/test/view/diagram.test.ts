import { describe, expect, it } from "vitest";

import { paletteFromTheme } from "@/jetbrains/src/diagram/diagram-palette.ts";
import { RENDERER_FOLDER, rendererPublicPath } from "@/jetbrains/src/diagram/renderer-location.ts";
import { watchTheme } from "@/jetbrains/src/diagram/theme-watch.ts";
import { FIXED_PALETTES } from "@/shared/src/node/diagram/palette.ts";

const COLORS = {
  background: "#2b2d30",
  foreground: "#dfe1e5",
  selection: "#214283ff",
  accent: "#548af7",
  lineNumber: "#4b5059",
  gutterBackground: "#2b2d30"
};

describe("paletteFromTheme", () => {
  it("reads the diagram's colours from the IDE's, without their alpha", () => {
    expect(paletteFromTheme(COLORS)).toEqual({
      background: "#2b2d30",
      text: "#dfe1e5",
      node: "#214283",
      border: "#548af7",
      line: "#4b5059",
      secondary: "#2b2d30",
      note: "#2b2d30"
    });
  });

  it("keeps a colour of the dark palette for one the IDE did not give as hex", () => {
    expect(
      paletteFromTheme({
        ...COLORS,
        accent: "blue"
      }).border
    ).toBe(FIXED_PALETTES.dark.border);
  });
});

describe("the renderer's place", () => {
  it("is a file of the plugin's public folder, named for the platform", () => {
    expect(rendererPublicPath().startsWith(`${RENDERER_FOLDER}/mermaid-svg`)).toBe(true);
  });
});

describe("watchTheme", () => {
  it("stops quietly where the host has no matchMedia", () => {
    expect(watchTheme(() => undefined)()).toBeUndefined();
  });
});
