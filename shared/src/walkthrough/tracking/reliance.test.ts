import { describe, expect, it } from "vitest";

import type { ChatTurn, ContentHash, ReliedPath, Walkthrough, WalkthroughStep } from "@/shared/src/model.ts";
import { contentHash, lineRange, projectPath, reliedPath, turnId } from "@/shared/src/walkthrough/model/brands.ts";
import { isWalkthroughStep } from "@/shared/src/walkthrough/model/guards.ts";
import { reloadPrompt } from "@/shared/src/walkthrough/parsing/walkthrough-prompt.ts";

import { decodeChat, encodeChat } from "./recents.ts";
import { earliestStaleStep, earliestStepByPath, findStale, spliceSteps } from "./reliance.ts";

function required<T>(value: T | undefined) {
  if (value === undefined) {
    throw new Error("bad fixture");
  }

  return value;
}

function hashOf(letter: string) {
  return required<ContentHash>(contentHash(letter.repeat(64)));
}

function pathOf(text: string) {
  return required<ReliedPath>(reliedPath(text));
}

function stepOf({ file, relies }: { file: string; relies?: Record<string, string> }) {
  return {
    file: required(projectPath(file)),
    lines: required(
      lineRange({
        start: 1,
        end: 3
      })
    ),
    title: `Step in ${file}`,
    explanation: "e",
    mermaid: undefined,
    narration: "n",
    area: undefined,
    focus: [],
    ...(relies === undefined
      ? {}
      : {
          reliesOn: Object.entries(relies).map(([path, letter]) => ({
            path: pathOf(path),
            hash: hashOf(letter)
          }))
        })
  } satisfies WalkthroughStep;
}

const steps = [
  stepOf({
    file: "w.js",
    relies: {
      "w.js": "a"
    }
  }),
  stepOf({
    file: "x.js",
    relies: {
      "x.js": "b",
      "xx.js": "c"
    }
  }),
  stepOf({
    file: "y.js",
    relies: {
      "y.js": "d",
      "node_modules/dep/index.js": "e"
    }
  })
];

function current(entries: Record<string, string>) {
  return new Map(Object.entries(entries).map(([path, letter]) => [pathOf(path), hashOf(letter)] as const));
}

const unchanged = {
  "w.js": "a",
  "x.js": "b",
  "xx.js": "c",
  "y.js": "d",
  "node_modules/dep/index.js": "e"
};

describe("earliestStaleStep", () => {
  it("is undefined when nothing changed", () => {
    expect(
      earliestStaleStep({
        steps,
        currentHashes: current(unchanged)
      })
    ).toBeUndefined();
  });

  it("points at the step of a changed file", () => {
    expect(
      earliestStaleStep({
        steps,
        currentHashes: current({
          ...unchanged,
          "y.js": "f"
        })
      })
    ).toBe(2);
  });

  it("points at the importing step when a transitive file changed", () => {
    expect(
      earliestStaleStep({
        steps,
        currentHashes: current({
          ...unchanged,
          "xx.js": "f"
        })
      })
    ).toBe(1);
  });

  it("counts a library file of a later step", () => {
    const result = findStale({
      steps,
      currentHashes: current({
        ...unchanged,
        "node_modules/dep/index.js": "f"
      })
    });
    expect(result).toEqual({
      stepIndex: 2,
      changed: ["node_modules/dep/index.js"]
    });
  });

  it("counts a missing file as changed", () => {
    const rest = Object.fromEntries(Object.entries(unchanged).filter(([path]) => path !== "xx.js"));
    expect(
      earliestStaleStep({
        steps,
        currentHashes: current(rest)
      })
    ).toBe(1);
  });

  it("collects the changed files from the earliest step on", () => {
    const result = findStale({
      steps,
      currentHashes: current({
        ...unchanged,
        "xx.js": "f",
        "y.js": "f"
      })
    });
    expect(result).toEqual({
      stepIndex: 1,
      changed: ["xx.js", "y.js"]
    });
  });

  it("never flags a step saved without reliesOn", () => {
    expect(
      earliestStaleStep({
        steps: [
          stepOf({
            file: "old.js"
          })
        ],
        currentHashes: new Map()
      })
    ).toBeUndefined();
  });
});

describe("earliestStepByPath", () => {
  it("maps each path to the first step that relies on it", () => {
    const shared = [
      stepOf({
        file: "a.js",
        relies: {
          "lib.js": "a"
        }
      }),
      stepOf({
        file: "b.js",
        relies: {
          "lib.js": "a"
        }
      })
    ];
    expect(earliestStepByPath(shared).get(pathOf("lib.js"))).toBe(0);
  });
});

describe("spliceSteps", () => {
  const walkthrough: Walkthrough = {
    title: "T",
    summary: "S",
    steps
  };

  it("keeps the steps before fromIndex and replaces the rest", () => {
    const replacement = [
      stepOf({
        file: "new.js"
      })
    ];
    const result = spliceSteps({
      walkthrough,
      fromIndex: 1,
      replacement
    });
    expect(result.steps).toEqual([steps[0], ...replacement]);
    expect(result.title).toBe("T");
  });

  it("takes a new title or summary, and keeps the one the answer left blank", () => {
    const result = spliceSteps({
      walkthrough,
      fromIndex: 1,
      replacement: [],
      heading: {
        title: "New",
        summary: " "
      }
    });
    expect(result.title).toBe("New");
    expect(result.summary).toBe("S");
  });
});

describe("reloadPrompt", () => {
  it("names the kept steps, the steps to rewrite, the changed files and the answer format", () => {
    const prompt = reloadPrompt({
      walkthrough: {
        title: "T",
        summary: "S",
        steps
      },
      fromIndex: 1,
      changed: [pathOf("xx.js")]
    });
    expect(prompt).toContain("Steps that stay (1 to 1)");
    expect(prompt).toContain('1. "Step in w.js"');
    expect(prompt).toContain("from step 2");
    expect(prompt).toContain("`xx.js`");
    expect(prompt).toContain("## Answer format");
  });
});

describe("recents round trip", () => {
  const turn: ChatTurn = {
    id: required(turnId(0)),
    role: "agent",
    text: "t",
    walkthrough: {
      title: "T",
      summary: "S",
      steps
    }
  };

  it("keeps reliesOn", () => {
    const decoded = decodeChat(encodeChat([turn]));
    expect(decoded.ok && decoded.value[0]?.walkthrough?.steps[1]?.reliesOn).toEqual(steps[1]?.reliesOn);
    expect(isWalkthroughStep(steps[1])).toBe(true);
  });

  it("loads an older chat without the field", () => {
    const old = {
      ...turn,
      walkthrough: {
        title: "T",
        summary: "S",
        steps: [
          stepOf({
            file: "a.js"
          })
        ]
      }
    };
    const decoded = decodeChat(encodeChat([old]));
    expect(decoded.ok && decoded.value[0]?.walkthrough?.steps[0]?.reliesOn).toBeUndefined();
    expect(decoded.ok).toBe(true);
  });

  it("refuses a malformed hash", () => {
    const text = encodeChat([turn]).replace("a".repeat(64), "xyz");
    expect(decodeChat(text).ok).toBe(false);
  });
});
