import { describe, expect, it } from "vitest";

import { animateDiagram } from "@/jetbrains/src/diagram/animate-svg.ts";

const NODE = '<rect x="0" width="10" rx="3" fill="#123"/>';
const EDGE = '<path class="edgePath" d="M 0 0 L 9 0" stroke-dasharray="3 3" />';
const ARROWHEAD = '<polygon points="0,0 -7,3 -7,-3" stroke-linejoin="round"/>';
const GROUND = '<rect x="0" y="0" width="99" height="99" fill="#000"/>';

describe("animateDiagram", () => {
  it("brings the boxes in one after another", () => {
    const animated = animateDiagram(`${NODE}${NODE}`);
    expect(animated).toContain('dur="0.40s"');
    expect(animated).toContain('dur="0.52s"');
  });

  it("gives each edge one dash pattern and a flow along it", () => {
    const animated = animateDiagram(EDGE);
    expect(animated.match(/stroke-dasharray=/gu)).toHaveLength(1);
    expect(animated).toContain('attributeName="stroke-dashoffset"');
  });

  it("leaves the ground and the arrowheads as they are", () => {
    expect(animateDiagram(`${GROUND}${ARROWHEAD}`)).toBe(`${GROUND}${ARROWHEAD}`);
  });
});
