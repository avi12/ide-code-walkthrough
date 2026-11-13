import { inflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { codePicture, encodePng, renderCode } from "./code-image.ts";

const code = [
  {
    number: 9,
    text: "val x = 1"
  },
  {
    number: 10,
    text: "\treturn x"
  }
];

describe("code image", () => {
  it("encodes a PNG of the drawn size that inflates to its raster", () => {
    const picture = codePicture({
      code,
      highlighted: {
        start: 10,
        end: 10
      }
    });
    expect(picture?.mimeType).toBe("image/png");
    const bytes = Buffer.from(picture?.bytes ?? []);
    expect(bytes.subarray(1, 4).toString("ascii")).toBe("PNG");
    expect(bytes.readUInt32BE(16)).toBe(picture?.width);
    expect(bytes.readUInt32BE(20)).toBe(picture?.height);
    const idat = bytes.indexOf("IDAT");
    const length = bytes.readUInt32BE(idat - 4);
    const raw = inflateSync(bytes.subarray(idat + 4, idat + 4 + length));
    expect(raw.length).toBe(((picture?.width ?? 0) * 3 + 1) * (picture?.height ?? 0));
  });

  it("paints the highlighted band and the text, and returns nothing without code", () => {
    const pixels =
      renderCode({
        code,
        highlighted: {
          start: 10,
          end: 10
        }
      })?.pixels ?? new Uint8Array();
    const colors = new Set<string>();
    for (let index = 0; index < pixels.length; index += 3) {
      colors.add(`${pixels[index]},${pixels[index + 1]},${pixels[index + 2]}`);
    }
    expect(colors).toContain("46,67,110");
    expect(colors).toContain("223,225,229");
    expect(
      renderCode({
        code: [],
        highlighted: {
          start: 1,
          end: 1
        }
      })
    ).toBeUndefined();
  });

  it("draws characters the font lacks without failing", () => {
    const raster = renderCode({
      code: [
        {
          number: 1,
          text: "א \u{1F600}"
        }
      ],
      highlighted: {
        start: 1,
        end: 1
      }
    });
    expect(raster).toBeDefined();
    expect(raster === undefined ? undefined : encodePng(raster).width).toBe(raster?.width);
  });
});
