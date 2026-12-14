import { describe, expect, it } from "vitest";

import { spokenText } from "./spoken-text.ts";

describe("spokenText", () => {
  it("keeps the prose and drops code blocks, markers and link targets", () => {
    const markdown =
      "## Title\n- See [the docs](https://x.dev) for **more**\n```ts\nconst a = 1;\n```\n| a | b |\n|---|---|";
    expect(spokenText(markdown)).toBe("Title See the docs for more a b");
  });
});
