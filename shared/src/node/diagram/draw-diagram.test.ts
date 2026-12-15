import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { drawDiagram } from "./draw-diagram.ts";
import { FIXED_PALETTES, opaqueColor } from "./palette.ts";
import { rendererFileName } from "./renderer-process.ts";

const PALETTE = FIXED_PALETTES.dark;
const BINARY = "/plugin/native/mermaid-svg";
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>';

describe("drawDiagram", () => {
  it("sends the source and the palette as one JSON request and returns the picture", async () => {
    const requests: string[] = [];
    const drawing = await drawDiagram({
      source: "flowchart TD\n  A --> B",
      palette: PALETTE,
      binary: BINARY,
      run({ request }) {
        requests.push(request);
        return Promise.resolve(SVG);
      }
    });
    expect(drawing).toEqual({
      kind: "svg",
      svg: SVG
    });
    expect(JSON.parse(requests[0] ?? "")).toEqual({
      source: "flowchart TD\n  A --> B",
      palette: PALETTE
    });
  });

  it("falls back to the source, with the reason, when the renderer fails", async () => {
    const drawing = await drawDiagram({
      source: "gantt\n  title x",
      palette: PALETTE,
      binary: BINARY,
      run: () => Promise.reject(new Error("unsupported diagram"))
    });
    expect(drawing).toEqual({
      kind: "source",
      source: "gantt\n  title x",
      reason: "unsupported diagram"
    });
  });

  it("falls back to the source when the output is no SVG, and for an empty diagram", async () => {
    const noPicture = await drawDiagram({
      source: "flowchart TD\n  A --> B",
      palette: PALETTE,
      binary: BINARY,
      run: () => Promise.resolve("oops")
    });
    expect(noPicture.kind).toBe("source");
    const empty = await drawDiagram({
      source: "  \n",
      palette: PALETTE,
      binary: BINARY,
      run: () => Promise.reject(new Error("never asked"))
    });
    expect(empty.kind).toBe("source");
  });
});

describe("opaqueColor", () => {
  it("drops an alpha channel and refuses what is no hex colour", () => {
    expect(
      opaqueColor({
        color: "#12345678",
        fallback: "#000000"
      })
    ).toBe("#123456");
    expect(
      opaqueColor({
        color: "#abcdef",
        fallback: "#000000"
      })
    ).toBe("#abcdef");
    expect(
      opaqueColor({
        color: "red",
        fallback: "#000000"
      })
    ).toBe("#000000");
  });
});

// A fresh CI runner starts the native renderer cold (antivirus scan, page-in): two spawns take well over vitest's 5 s.
const COLD_START_TIMEOUT_MS = 60_000;

const BUILT = fileURLToPath(
  new URL(`../../../native/target/release/${rendererFileName(process.platform)}`, import.meta.url)
);

describe.skipIf(!existsSync(BUILT))("the built renderer (bun run build:renderer)", () => {
  it(
    "draws a sequence diagram and refuses text that is no diagram",
    async () => {
      const drawn = await drawDiagram({
        source: "sequenceDiagram\n  User->>App: click",
        palette: FIXED_PALETTES.light,
        binary: BUILT
      });
      expect(drawn.kind).toBe("svg");
      const refused = await drawDiagram({
        source: "this is not mermaid",
        palette: FIXED_PALETTES.light,
        binary: BUILT
      });
      expect(refused.kind).toBe("source");
    },
    COLD_START_TIMEOUT_MS
  );
});
