import { describe, expect, it } from "vitest";

import { runToEnd } from "@/shared/src/agent/run/run-test-support.ts";
import { accessToken } from "@/shared/src/node/copilot/auth/access.ts";
import { sessionId } from "@/shared/src/walkthrough/index.ts";

import { createMicrosoftCopilotBackend, newMicrosoftCopilotState } from "./copilot-backend.ts";

describe("MicrosoftCopilotBackend", () => {
  it("runs a request through the hub and ends with one finished event", async () => {
    const state = newMicrosoftCopilotState({
      acquire: () =>
        Promise.resolve({
          kind: "acquired",
          token: accessToken("t")
        })
    });
    const backend = createMicrosoftCopilotBackend({
      state,
      projectTools: () => ({ run: () => Promise.reject(new Error("no tools expected")) }),
      onSignedOut() {},
      chat: () =>
        Promise.resolve({
          kind: "answered",
          text: "A plain answer",
          conversation: sessionId("conv-1"),
          remainingAllowance: 5
        })
    });
    const events = await runToEnd({ backend });
    expect(events.map(event => event.type)).toEqual(["progress", "session", "finished"]);
    expect(events.at(-1)).toMatchObject({
      type: "finished",
      text: "A plain answer"
    });
  });
});
