import { describe, expect, it } from "vitest";

import type { TokenResult } from "./access.ts";
import { accessToken, AllowanceGate, CachedTokenSource } from "./access.ts";
import type { HubChat } from "./copilot-transport.ts";
import { MicrosoftCopilotTransport } from "./copilot-transport.ts";
import type { HubOutcome } from "./hub-protocol.ts";
import { isWindows10OrLater, msalRuntimePath, tokenOfHelperRun } from "./msal-token-source.ts";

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
  const tokens = new CachedTokenSource(
    {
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
    1_000_000,
    () => NOW
  );
  const allowance = new AllowanceGate(3_600_000, () => NOW);
  const transport = new MicrosoftCopilotTransport({
    chat,
    tokens,
    allowance,
    formatTime: milliseconds => new Date(milliseconds).toISOString()
  });
  return {
    transport,
    allowance,
    used,
    prompts,
    mints: () => mints
  };
}

const answered: HubOutcome = {
  kind: "answered",
  text: "ok",
  conversation: undefined,
  remainingAllowance: 10
};

describe("MicrosoftCopilotTransport", () => {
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
      message: "Microsoft Copilot's free daily allowance (50 messages) is used up until 2026-11-11T00:00:00.000Z"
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

  it("gives up after a second refusal", async () => {
    const { transport } = setup({ outcomes: [{ kind: "token-refused" }, { kind: "token-refused" }] });
    expect(
      await transport.ask({
        prompt: "hi",
        signal
      })
    ).toMatchObject({ type: "failed" });
  });

  it("explains a missing account", async () => {
    const { transport } = setup({
      outcomes: [],
      tokenResult: {
        kind: "unavailable",
        reason: "no token"
      }
    });
    expect(
      await transport.ask({
        prompt: "hi",
        signal
      })
    ).toEqual({
      type: "failed",
      message:
        "Microsoft Copilot needs the personal Microsoft account Windows is signed in to, and Git for Windows: no token"
    });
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
  it("takes the token from stdout of a clean run and the reason from stderr otherwise", () => {
    expect(
      tokenOfHelperRun({
        exitCode: 0,
        stdout: " tok\n",
        stderr: ""
      })
    ).toEqual({
      kind: "acquired",
      token: "tok"
    });
    expect(
      tokenOfHelperRun({
        exitCode: 1,
        stdout: "",
        stderr: "no token\n"
      })
    ).toEqual({
      kind: "unavailable",
      reason: "no token"
    });
    expect(
      tokenOfHelperRun({
        exitCode: 0,
        stdout: "",
        stderr: ""
      })
    ).toEqual({
      kind: "unavailable",
      reason: "The MSAL helper printed no token"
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

  it("offers Copilot only on Windows 10 or later", () => {
    expect(
      isWindows10OrLater({
        platform: "win32",
        release: "10.0.26300"
      })
    ).toBe(true);
    expect(
      isWindows10OrLater({
        platform: "win32",
        release: "6.3.9600"
      })
    ).toBe(false);
    expect(
      isWindows10OrLater({
        platform: "linux",
        release: "10.0.1"
      })
    ).toBe(false);
  });
});
