import { deflateSync } from "node:zlib";

import type { Picture } from "./protocol.ts";
import type { CodeLine } from "./view.ts";

/*
 * Pictures for Gemini, in pure TypeScript: the step's code as large numbered lines, drawn with a built-in 5x7 bitmap
 * font into an RGB raster and encoded as a PNG (node:zlib only). There is no canvas or image dependency, and no
 * syntax colouring: the editor's own look is not reachable from the extension host.
 */

/** Each glyph is 5 column bytes, bit 0 on top; ASCII 32 to 126. */
const GLYPHS: readonly string[] = [
  "0000000000",
  "00005f0000",
  "0007000700",
  "147f147f14",
  "242a7f2a12",
  "2313086462",
  "3649562050",
  "0005030000",
  "001c224100",
  "0041221c00",
  "2a1c7f1c2a",
  "08083e0808",
  "0050300000",
  "0808080808",
  "0060600000",
  "2010080402",
  "3e5149453e",
  "00427f4000",
  "4261514946",
  "2141454b31",
  "1814127f10",
  "2745454539",
  "3c4a494930",
  "0171090503",
  "3649494936",
  "064949291e",
  "0036360000",
  "0056360000",
  "0814224100",
  "1414141414",
  "0041221408",
  "0201510906",
  "324979413e",
  "7e1111117e",
  "7f49494936",
  "3e41414122",
  "7f4141221c",
  "7f49494941",
  "7f09090901",
  "3e4149497a",
  "7f0808087f",
  "00417f4100",
  "2040413f01",
  "7f08142241",
  "7f40404040",
  "7f020c027f",
  "7f0408107f",
  "3e4141413e",
  "7f09090906",
  "3e4151215e",
  "7f09192946",
  "4649494931",
  "01017f0101",
  "3f4040403f",
  "1f2040201f",
  "3f4038403f",
  "6314081463",
  "0708700807",
  "6151494543",
  "007f414100",
  "0204081020",
  "0041417f00",
  "0402010204",
  "4040404040",
  "0001020400",
  "2054545478",
  "7f48444438",
  "3844444420",
  "384444487f",
  "3854545418",
  "087e090102",
  "0c5252523e",
  "7f08040478",
  "00447d4000",
  "2040443d00",
  "7f10284400",
  "00417f4000",
  "7c04180478",
  "7c08040478",
  "3844444438",
  "7c14141408",
  "081414187c",
  "7c08040408",
  "4854545420",
  "043f444020",
  "3c4040207c",
  "1c2040201c",
  "3c4030403c",
  "4428102844",
  "0c5050503c",
  "4464544c44",
  "0008364100",
  "00007f0000",
  "0041360800",
  "1008081008"
];

const GLYPH_COLUMNS = 5;
const GLYPH_ROWS = 7;
const SCALE = 3;
const CELL_WIDTH = (GLYPH_COLUMNS + 1) * SCALE;
const LINE_HEIGHT = 30;
const PADDING = 16;
const MAX_WIDTH = 1600;
const MAX_LINES = 40;
const NUMBER_GAP = 2;
const FIRST_GLYPH = 32;
const UNKNOWN_GLYPH = "7f4141417f";
const TAB = "    ";

type Rgb = readonly [number, number, number];
const BACKGROUND: Rgb = [0x1e, 0x1f, 0x22];
const HIGHLIGHT: Rgb = [0x2e, 0x43, 0x6e];
const TEXT: Rgb = [0xdf, 0xe1, 0xe5];
const NUMBERS: Rgb = [0x8c, 0x8f, 0x94];

export interface Raster {
  readonly width: number;
  readonly height: number;
  /** RGB, three bytes per pixel, rows top to bottom. */
  readonly pixels: Uint8Array;
}

function glyphColumns(character: string) {
  const code = character.codePointAt(0) ?? 0;
  const hex = GLYPHS[code - FIRST_GLYPH] ?? UNKNOWN_GLYPH;
  return Array.from({ length: GLYPH_COLUMNS }, (_, column) =>
    Number.parseInt(hex.slice(column * 2, column * 2 + 2), 16)
  );
}

function fillRect({
  raster,
  rect,
  color
}: {
  raster: Raster;
  rect: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
  color: Rgb;
}) {
  for (let row = Math.max(0, rect.top); row < Math.min(raster.height, rect.top + rect.height); row += 1) {
    for (let column = Math.max(0, rect.left); column < Math.min(raster.width, rect.left + rect.width); column += 1) {
      raster.pixels.set(color, (row * raster.width + column) * BYTES_PER_PIXEL);
    }
  }
}

const BYTES_PER_PIXEL = 3;

function drawGlyphColumn({
  raster,
  bits,
  left,
  top,
  color
}: {
  raster: Raster;
  bits: number;
  left: number;
  top: number;
  color: Rgb;
}) {
  for (let row = 0; row < GLYPH_ROWS; row += 1) {
    const isLit = (bits >> row) % 2 === 1;
    if (isLit) {
      fillRect({
        raster,
        rect: {
          left,
          top: top + row * SCALE,
          width: SCALE,
          height: SCALE
        },
        color
      });
    }
  }
}

function drawText({
  raster,
  text,
  origin,
  color
}: {
  raster: Raster;
  text: string;
  origin: {
    left: number;
    top: number;
  };
  color: Rgb;
}) {
  for (const [index, character] of [...text].entries()) {
    const left = origin.left + index * CELL_WIDTH;
    for (const [column, bits] of glyphColumns(character).entries()) {
      drawGlyphColumn({
        raster,
        bits,
        left: left + column * SCALE,
        top: origin.top,
        color
      });
    }
  }
}

/** The code with `highlighted` (1-based, inclusive) on a band; undefined when there is no code. */
export function renderCode({
  code,
  highlighted
}: {
  code: readonly CodeLine[];
  highlighted: {
    readonly start: number;
    readonly end: number;
  };
}) {
  const shown = code.slice(0, MAX_LINES);
  if (shown.length === 0) {
    return undefined;
  }

  const numberWidth = Math.max(...shown.map(line => String(line.number).length));
  const gutterColumns = numberWidth + NUMBER_GAP;
  const lines = shown.map(line => ({
    number: line.number,
    text: line.text.replaceAll("\t", TAB)
  }));
  const longest = Math.max(...lines.map(line => [...line.text].length)) + gutterColumns;
  const width = Math.min(MAX_WIDTH, PADDING * 2 + longest * CELL_WIDTH);
  const height = PADDING * 2 + shown.length * LINE_HEIGHT;
  const raster: Raster = {
    width,
    height,
    pixels: new Uint8Array(width * height * 3)
  };
  fillRect({
    raster,
    rect: {
      left: 0,
      top: 0,
      width,
      height
    },
    color: BACKGROUND
  });
  const glyphTop = (LINE_HEIGHT - GLYPH_ROWS * SCALE) / 2;
  for (const [index, line] of lines.entries()) {
    const top = PADDING + index * LINE_HEIGHT;
    const isHighlighted = line.number >= highlighted.start && line.number <= highlighted.end;
    if (isHighlighted) {
      fillRect({
        raster,
        rect: {
          left: 0,
          top,
          width,
          height: LINE_HEIGHT
        },
        color: HIGHLIGHT
      });
    }

    drawText({
      raster,
      text: String(line.number).padStart(numberWidth),
      origin: {
        left: PADDING,
        top: top + glyphTop
      },
      color: NUMBERS
    });
    drawText({
      raster,
      text: line.text,
      origin: {
        left: PADDING + gutterColumns * CELL_WIDTH,
        top: top + glyphTop
      },
      color: TEXT
    });
  }
  return raster;
}

const CRC_TABLE: readonly number[] = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value % 2 === 1 ? 0xed_b8_83_20 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

const CRC_MASK = 0xff_ff_ff_ff;
const BYTE_MASK = 0xff;
const BITS_PER_BYTE = 8;

function crc32(bytes: Uint8Array) {
  let crc = CRC_MASK;
  for (const byte of bytes) {
    crc = (CRC_TABLE[(crc ^ byte) & BYTE_MASK] ?? 0) ^ (crc >>> BITS_PER_BYTE);
  }
  return (crc ^ CRC_MASK) >>> 0;
}

function chunk({ type, data }: { type: string; data: Uint8Array }) {
  const typed = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, checksum]);
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const BIT_DEPTH = 8;
const COLOR_TYPE_RGB = 2;
const HEADER_HEIGHT_OFFSET = 4;
const HEADER_BIT_DEPTH_OFFSET = 8;
const HEADER_COLOR_TYPE_OFFSET = 9;

/** An RGB raster as a PNG. */
export function encodePng(raster: Raster) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(raster.width, 0);
  header.writeUInt32BE(raster.height, HEADER_HEIGHT_OFFSET);
  header[HEADER_BIT_DEPTH_OFFSET] = BIT_DEPTH;
  header[HEADER_COLOR_TYPE_OFFSET] = COLOR_TYPE_RGB;
  const rowBytes = raster.width * 3;
  const filtered = Buffer.alloc((rowBytes + 1) * raster.height);
  for (let row = 0; row < raster.height; row += 1) {
    filtered.set(raster.pixels.subarray(row * rowBytes, (row + 1) * rowBytes), row * (rowBytes + 1) + 1);
  }
  const bytes = Buffer.concat([
    PNG_SIGNATURE,
    chunk({
      type: "IHDR",
      data: header
    }),
    chunk({
      type: "IDAT",
      data: deflateSync(filtered)
    }),
    chunk({
      type: "IEND",
      data: new Uint8Array(0)
    })
  ]);
  return {
    bytes,
    mimeType: "image/png",
    width: raster.width,
    height: raster.height
  } satisfies Picture;
}

/** The picture of a step's code, or undefined when there is none. */
export function codePicture({
  code,
  highlighted
}: {
  code: readonly CodeLine[];
  highlighted: {
    readonly start: number;
    readonly end: number;
  };
}) {
  const raster = renderCode({
    code,
    highlighted
  });
  return (raster === undefined ? undefined : encodePng(raster)) satisfies Picture | undefined;
}
