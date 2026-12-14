// The motion a diagram has while its step is read aloud: the boxes appear one after another, and the edges carry a
// flow along them. It is written as the SVG's own animation, which the IDE's renderer plays.

/** Seconds between one box appearing and the next, and how long each takes. */
const BOX_STAGGER_SECONDS = 0.12;
const BOX_FADE_SECONDS = 0.4;
const FLOW = '<animate attributeName="stroke-dashoffset" from="22" to="0" dur="0.9s" repeatCount="indefinite"/>';
const FLOW_DASHES = "6 5";
const KEY_TIME_DECIMALS = 3;
const DURATION_DECIMALS = 2;

const EDGE = /<path\b([^>]*\bclass="edgePath"[^>]*?)\s*\/>/gu;
const DASHES = /\sstroke-dasharray="[^"]*"/u;
/** A node's shape: a rounded box, or a diamond and the like. Arrowheads are polygons without a node's join. */
const BOX = /<(rect|polygon)\b([^>]*\b(?:rx="3"|stroke-linejoin="round")[^>]*?)\s*\/>/gu;

function fadeIn(index: number) {
  const delay = index * BOX_STAGGER_SECONDS;
  const duration = delay + BOX_FADE_SECONDS;
  const startsAt = (delay / duration).toFixed(KEY_TIME_DECIMALS);
  return `<animate attributeName="opacity" values="0;0;1" keyTimes="0;${startsAt};1" dur="${duration.toFixed(DURATION_DECIMALS)}s" fill="freeze"/>`;
}

/** The same drawing, with that motion. */
export function animateDiagram(svg: string) {
  let boxes = 0;
  const appearing = svg.replace(BOX, (shape, tag: string, attributes: string) => {
    const isArrowhead = tag === "polygon" && /points="0,0 /u.test(attributes);
    if (isArrowhead) {
      return shape;
    }

    const fade = fadeIn(boxes);
    boxes += 1;
    return `<${tag}${attributes}>${fade}</${tag}>`;
  });
  return appearing.replace(
    EDGE,
    (_edge, attributes: string) =>
      `<path${attributes.replace(DASHES, "")} stroke-dasharray="${FLOW_DASHES}">${FLOW}</path>`
  );
}
