import { describe, expect, it } from "vitest";

import type { AgentEvent } from "@/shared/src/index.ts";

import { createRunRelay } from "./run-relay.ts";

const event: AgentEvent = {
  type: "progress",
  text: "reading"
};

describe("a run across a hot swap", () => {
  it("hands the next listener what arrived with none", () => {
    const relay = createRunRelay();
    const first: AgentEvent[] = [];
    const second: AgentEvent[] = [];
    relay.attach(received => first.push(received));
    relay.push(event);
    relay.detach();
    relay.push(event);
    relay.attach(received => second.push(received));

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
  });
});
