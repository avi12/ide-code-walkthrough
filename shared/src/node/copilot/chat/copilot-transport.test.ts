import { describe, expect, it } from "vitest";

import type { TokenResult } from "@/shared/src/node/copilot/auth/access.ts";
import { accessToken, createAllowanceGate, createCachedTokenSource } from "@/shared/src/node/copilot/auth/access.ts";
import { createMsalRuntimeTokenSource, msalRuntimePath } from "@/shared/src/node/copilot/auth/msal-token-source.ts";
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
  const paged: string[] = [];
  const used: string[] = [];
  let mints = 0;
  const queue = [...outcomes];
  function chat({ token, prompt }: Parameters<HubChat>[0]) {
    used.push(token);
    prompts.push(prompt);
    const next = queue.shift();
    return Promise.resolve(
      next ??
        ({
          kind: "failed",
          reason: "no more outcomes"
        } as const)
    );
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
  const allowance = createAllowanceGate({
    fallbackPauseMs: 3_600_000,
    now: () => NOW
  });
  const transport = createCopilotTransport({
    chat,
    page({ prompt }) {
      paged.push(prompt);
      return Promise.resolve({
        kind: "answered",
        text: "from the page",
        conversation: undefined,
        remainingAllowance: undefined
      });
    },
    tokens,
    allowance,
    formatTime: milliseconds => new Date(milliseconds).toISOString()
  });
  return {
    transport,
    allowance,
    used,
    prompts,
    paged,
    mints: () => mints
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
    const { transport } = setup({ outcomes: [answered] });
    expect(
      await transport.ask({
        prompt: "hi",
        signal
      })
    ).toEqual({
      type: "answered",
      text: "ok",
      conversation: undefined
    });
  });

  it("parks the gate when the last free message was used", async () => {
    const { transport, allowance } = setup({
      outcomes: [
        {
          ...answered,
          remainingAllowance: 0
        }
      ]
    });
    await transport.ask({
      prompt: "hi",
      signal
    });
    expect(allowance.spentUntil()).toBe(NOW + 3_600_000);
  });

  it("sends nothing while the allowance is spent, and says when it resets", async () => {
    const reset = Date.parse("2026-11-11T00:00:00Z");
    const { transport, prompts } = setup({
      outcomes: [
        {
          kind: "allowance-spent",
          resetAt: reset
        },
        answered
      ]
    });
    const first = await transport.ask({
      prompt: "hi",
      signal
    });
    expect(first).toEqual({
      type: "failed",
      message: "Microsoft Copilot's free daily allowance is used up until 2026-11-11T00:00:00.000Z"
    });
    await transport.ask({
      prompt: "again",
      signal
    });
    expect(prompts).toEqual(["hi"]);
  });

  it("retries once with a fresh token when the hub refuses it", async () => {
    const { transport, used } = setup({ outcomes: [{ kind: "token-refused" }, answered] });
    expect(
      await transport.ask({
        prompt: "hi",
        signal
      })
    ).toMatchObject({ type: "answered" });
    expect(used).toEqual(["t1", "t2"]);
  });

  it("sends again a message that never went out, but not one that did", async () => {
    const unsent: HubOutcome = {
      kind: "failed",
      reason: "closed",
      network: "unsent"
    };
    const request = {
      prompt: "q",
      signal: new AbortController().signal
    };
    const first = setup({ outcomes: [unsent, answered] });
    expect(await first.transport.ask(request)).toMatchObject({ type: "answered" });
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
    expect(await second.transport.ask(request)).toMatchObject({
      type: "failed",
      network: "dropped"
    });
    expect(second.used).toHaveLength(1);
  });

  it("asks on the page after a second refusal", async () => {
    const { transport, paged } = setup({ outcomes: [{ kind: "token-refused" }, { kind: "token-refused" }] });
    expect(
      await transport.ask({
        prompt: "hi",
        signal
      })
    ).toMatchObject({ text: "from the page" });
    expect(paged).toEqual(["hi"]);
  });

  it("asks on the page where there is no token, as off Windows", async () => {
    const { transport, used } = setup({
      outcomes: [],
      tokenResult: {
        kind: "unavailable",
        reason: "Signing in with MSAL needs Windows"
      }
    });
    expect(
      await transport.ask({
        prompt: "hi",
        signal
      })
    ).toMatchObject({ text: "from the page" });
    expect(used).toEqual([]);
  });

  it("reports a cancelled run", async () => {
    const { transport } = setup({ outcomes: [{ kind: "cancelled" }] });
    expect(
      await transport.ask({
        prompt: "hi",
        signal
      })
    ).toEqual({
      type: "failed",
      message: "Cancelled"
    });
  });
});

describe("the MSAL helper", () => {
  it("hands the addon's token over, and its reason when it has none", async () => {
    function source(acquireToken: () => Promise<string>) {
      return createMsalRuntimeTokenSource({
        clientId: "client",
        scope: "scope",
        addonFile: "msal-token.node",
        platform: "win32",
        environment: {
          PADE_MSALRUNTIME: "C:/x/msalruntime.dll"
        },
        load: () => ({ acquireToken })
      });
    }
    const { signal } = new AbortController();

    expect(await source(() => Promise.resolve("tok")).acquire(signal)).toEqual({
      kind: "acquired",
      token: "tok"
    });
    expect(await source(() => Promise.reject(new Error("no token"))).acquire(signal)).toEqual({
      kind: "unavailable",
      reason: "no token"
    });
  });

  it("finds the dll from the environment variable, else Git for Windows", () => {
    expect(
      msalRuntimePath({
        environment: {
          PADE_MSALRUNTIME: "C:\\x\\msalruntime.dll"
        }
      })
    ).toBe("C:\\x\\msalruntime.dll");
    const found = msalRuntimePath({
      environment: {
        ProgramFiles: "C:\\Program Files",
        LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local"
      },
      exists: file => file.startsWith("C:\\Users")
    });
    expect(found).toBe("C:\\Users\\a\\AppData\\Local\\Programs\\Git\\mingw64\\bin\\msalruntime.dll");
    expect(
      msalRuntimePath({
        environment: {},
        exists: () => false
      })
    ).toBeUndefined();
  });
});
