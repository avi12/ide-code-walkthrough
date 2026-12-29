// A downloaded logo drawn as a file of its own, where no page gives it a color. It is an untrusted SVG: nothing here reads
// it as more than text.
const ROOT_TAG = /<svg\b[^>]*>/i;
const SIZE_ATTRIBUTES = /\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi;
const FILL_ATTRIBUTE = /\sfill\s*=/i;
const VIEW_BOX_ATTRIBUTE = /\sviewBox\s*=/i;
const DIMENSION = /\s(width|height)\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/gi;

/** The root tag at `size`, still showing the whole drawing, filled with `color` where it names no fill. */
function sizedRoot({ tag, size, color }: { tag: string; size: number; color: string }) {
  const sizes = Object.fromEntries([...tag.matchAll(DIMENSION)].map(([, name = "", value]) => [name, value]));
  const hasOwnBox = VIEW_BOX_ATTRIBUTE.test(tag) || !sizes["width"] || !sizes["height"];
  const attributes = [
    `width="${size}"`,
    `height="${size}"`,
    hasOwnBox ? "" : `viewBox="0 0 ${sizes["width"]} ${sizes["height"]}"`,
    FILL_ATTRIBUTE.test(tag) ? "" : `fill="${color}"`
  ].filter(Boolean);
  return tag.replace(SIZE_ATTRIBUTES, "").replace(/^<svg/i, `<svg ${attributes.join(" ")}`);
}

/** The logo from its root tag on, which is what can be nested, at `size` and in `color`. */
export function themedLogo({ logo, size, color }: { logo: string; size: number; color: string }) {
  const svg = Buffer.from(logo.slice(logo.indexOf(",") + 1), "base64").toString("utf8");
  const start = Math.max(svg.search(ROOT_TAG), 0);
  return svg
    .slice(start)
    .replace(ROOT_TAG, tag =>
      sizedRoot({
        tag,
        size,
        color
      })
    )
    .replaceAll(/currentColor/gi, color);
}
