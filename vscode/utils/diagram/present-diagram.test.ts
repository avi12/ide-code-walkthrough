import { describe, expect, it } from "vitest";

import { FIXED_PALETTES } from "@/shared/src/node/diagram/palette.ts";
import { presentDiagram } from "@/vscode/utils/diagram/present-diagram.ts";

function surface() {
  const shown: string[] = [];
  return {
    shown,
    surface: {
      showImage(svg: string) {
        shown.push(`image ${svg}`);
        return Promise.resolve();
      },
      showSource(source: string) {
        shown.push(`source ${source}`);
        return Promise.resolve();
      },
      warn() {
        shown.push("warn");
      }
    }
  };
}

describe("presentDiagram", () => {
  it("shows the picture the renderer drew, and no warning", async () => {
    const { shown, surface: target } = surface();
    await presentDiagram({
      source: "flowchart TD\n  A --> B",
      palette: FIXED_PALETTES.dark,
      binary: "/ext/assets/native/mermaid-svg",
      surface: target,
      run: () => Promise.resolve("<svg/>")
    });
    expect(shown).toEqual(["image <svg/>"]);
  });

  it("warns and shows the source as text when the renderer cannot draw it", async () => {
    const { shown, surface: target } = surface();
    await presentDiagram({
      source: "gantt\n  title x",
      palette: FIXED_PALETTES.light,
      binary: "/ext/assets/native/mermaid-svg",
      surface: target,
      run: () => Promise.reject(new Error("unsupported"))
    });
    expect(shown).toEqual(["warn", "source gantt\n  title x"]);
  });
});
