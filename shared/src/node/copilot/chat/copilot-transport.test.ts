import { describe, expect, it } from "vitest";

import type { TokenResult } from "@/shared/src/node/copilot/auth/access.ts";
import { accessToken, createAllowanceGate, createCachedTokenSource } from "@/shared/src/node/copilot/auth/access.ts";
import type { HubOutcome } from "@/shared/src/node/copilot/hub/hub-protocol.ts";

import type { HubChat } from "./copilot-transport.ts";
import { createCopilotTransport } from "./copilot-transport.ts";

const signal = new AbortController().signal;
const NOW = Date.parse("2026-11-10T10:00:00Z");

function setup({
  outcomes,
  tokenResult = {
    kind: "acquired",
    token: accessToken("t")
  }
}: {
  outcomes: readonly HubOutcome[];
  tokenResult?: TokenResult;
}) {
  const prompts: string[] = [];
  let signedOut = 0;
  const used: string[] = [];
  let mints = 0;
  const queue = [...outcomes];
  function chat({ token, prompt }: Parameters<HubChat>[0]) {
    used.push(token);
    prompts.push(prompt);
    const next = queue.shift();
    return next === undefined ? Promise.reject(new Error("no more outcomes")) : Promise.resolve(next);
  }
  const tokens = createCachedTokenSource({
    source: {
      acquire() {
        mints += 1;
        return Promise.resolve(
          tokenResult.kind === "acquired"
            ? {
                kind: "acquired" as const,
                token: accessToken(`t${mints}`)
              }
            : tokenResult
        );
      }
    },
    lifetimeMs: 1_000_000,
    now: () => NOW
  });
  const allowance = createAllowanceGate(() => NOW);
  const transport = createCopilotTransport({
    chat,
    onSignedOut() {
      signedOut += 1;
    },
    tokens,
    allowance,
    formatTime: milliseconds => new Date(milliseconds).toISOString()
  });
  return {
    ask: (prompt = "hi") =>
      transport.ask({
        prompt,
        signal
      }),
    allowance,
    used,
    prompts,
    signedOut: () => signedOut
  };
}

const answered: HubOutcome = {
  kind: "answered",
  text: "ok",
  conversation: undefined,
  remainingAllowance: 10
};

describe("the Microsoft Copilot transport", () => {
  it("answers and carries the conversation", async () => {
    const { ask } = setup({ outcomes: [answered] });
    expect(await ask()).toEqual({
      type: "answered",
      text: "ok",
      conversation: undefined
    });
  });

  it("parks the gate when the last free message was used", async () => {
    const { ask, allowance } = setup({
      outcomes: [
        {
          ...answered,
          remainingAllowance: 0
        }
      ]
    });
    await ask();
    expect(allowance.spentUntil()).toBe(NOW + 3_600_000);
  });

  it("sends nothing while the allowance is spent, and says when it resets", async () => {
    const reset = Date.parse("2026-11-11T00:00:00Z");
    const { ask, prompts } = setup({
      outcomes: [
        {
          kind: "allowance-spent",
          resetAt: reset
        },
        answered
      ]
    });
    const first = await ask();
    expect(first).toEqual({
      type: "failed",
      message: "Microsoft Copilot's free daily allowance is used up until 2026-11-11T00:00:00.000Z."
    });
    await ask("again");
    expect(prompts).toEqual(["hi"]);
  });

  it("retries once with a fresh token when the hub refuses it", async () => {
    const { ask, used } = setup({ outcomes: [{ kind: "token-refused" }, answered] });
    expect(await ask()).toMatchObject({ type: "answered" });
    expect(used).toEqual(["t1", "t2"]);
  });

  it("sends again a message that never went out, but not one that did", async () => {
    const unsent: HubOutcome = {
      kind: "failed",
      reason: "closed",
      network: "unsent"
    };
    const first = setup({ outcomes: [unsent, answered] });
    expect(await first.ask()).toMatchObject({ type: "answered" });
    expect(first.used).toHaveLength(2);

    const second = setup({
      outcomes: [
        {
          ...unsent,
          network: "dropped"
        },
        answered
      ]
    });
    expect(await second.ask()).toMatchObject({
      type: "failed",
      network: "dropped"
    });
    expect(second.used).toHaveLength(1);
  });

  it("gives up after a second refusal", async () => {
    const { ask, used } = setup({ outcomes: [{ kind: "token-refused" }, { kind: "token-refused" }] });
    expect(await ask()).toMatchObject({ type: "failed" });
    expect(used).toEqual(["t1", "t2"]);
  });

  it("sends nothing while nobody is signed in, and tells the host", async () => {
    const { ask, used, signedOut } = setup({
      outcomes: [],
      tokenResult: {
        kind: "signedOut"
      }
    });
    expect(await ask()).toMatchObject({
      type: "failed",
      message: expect.stringContaining("Sign in")
    });
    expect(used).toEqual([]);
    expect(signedOut()).toBe(1);
  });

  it("says why there is no token for a signed-in account", async () => {
    const { ask, signedOut } = setup({
      outcomes: [],
      tokenResult: {
        kind: "unavailable",
        reason: "the server is busy"
      }
    });
    expect(await ask()).toEqual({
      type: "failed",
      message: "the server is busy"
    });
    expect(signedOut()).toBe(0);
  });

  it("reports a cancelled run", async () => {
    const { ask } = setup({ outcomes: [{ kind: "cancelled" }] });
    expect(await ask()).toEqual({
      type: "failed",
      message: "Cancelled"
    });
  });
});
