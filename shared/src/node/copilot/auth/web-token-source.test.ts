import { describe, expect, it } from "vitest";

import type { CodeRequest } from "./authorization-code.ts";
import { createWebTokenSource } from "./web-token-source.ts";
import type { MicrosoftSignIn } from "./web-token-source.ts";

const { signal } = new AbortController();
const REFUSED = Response.json({ error: "invalid_grant" }, { status: 400 });

/** Microsoft's server and the browser's codes, both answering in turn, with what they were asked. */
function setup({
  answers = [],
  codes = [],
  kept
}: {
  answers?: (object | Response)[];
  codes?: (string | undefined)[];
  kept?: string;
}) {
  const asked: Record<string, string>[] = [];
  const codeRequests: CodeRequest[] = [];
  const windows: CodeRequest[] = [];
  let signIn: MicrosoftSignIn | undefined = kept === undefined ? undefined : { refreshToken: kept };
  const source = createWebTokenSource({
    store: {
      load: () => Promise.resolve(signIn),
      save(next) {
        signIn = next;
        return Promise.resolve();
      },
      forget() {
        signIn = undefined;
        return Promise.resolve();
      }
    },
    askCode(request) {
      codeRequests.push(request);
      return Promise.resolve(codes.shift());
    },
    openWindow(request) {
      windows.push(request);
      return Promise.resolve();
    },
    fetch(_url, options) {
      asked.push(Object.fromEntries(new URLSearchParams(String(options?.body))));
      const answer = answers.shift();
      return Promise.resolve(answer instanceof Response ? answer : Response.json(answer));
    }
  });
  return {
    source,
    asked,
    codeRequests,
    windows,
    kept: () => signIn?.refreshToken
  };
}

function promptOf(request: CodeRequest | undefined) {
  return new URL(request?.url ?? "").searchParams.get("prompt");
}

describe("signing in at Microsoft's server", () => {
  it("opens no browser until the user signs in", async () => {
    const { source, asked, codeRequests, windows } = setup({ codes: ["a-code"] });
    expect(await source.acquire(signal)).toEqual({ kind: "signedOut" });
    expect([...asked, ...codeRequests, ...windows]).toEqual([]);
  });

  it("signs in with no window where the browser knows the account, and keeps what the next token is asked with", async () => {
    const { source, asked, codeRequests, windows, kept } = setup({
      codes: ["the-code"],
      answers: [
        {
          access_token: "first",
          refresh_token: "r1"
        },
        {
          access_token: "second",
          refresh_token: "r2"
        }
      ]
    });
    await source.signIn(signal);
    expect(promptOf(codeRequests[0])).toBe("none");
    expect(asked[0]).toMatchObject({
      grant_type: "authorization_code",
      code: "the-code"
    });
    expect(await source.acquire(signal)).toEqual({
      kind: "acquired",
      token: "second"
    });
    expect(asked[1]).toMatchObject({
      grant_type: "refresh_token",
      refresh_token: "r1"
    });
    expect(codeRequests).toHaveLength(1);
    expect(windows).toEqual([]);
    expect(kept()).toBe("r2");
  });

  it("opens Microsoft's own sign-in where the browser knows nobody", async () => {
    const { source, windows, kept } = setup({
      codes: [undefined, "the-code"],
      answers: [
        {
          access_token: "first",
          refresh_token: "r1"
        }
      ]
    });
    await source.signIn(signal);
    expect(windows).toHaveLength(1);
    expect(promptOf(windows[0])).toBeNull();
    expect(kept()).toBe("r1");
  });

  it("says so when the window closed with nobody signed in", async () => {
    const { source, kept } = setup({});
    await expect(source.signIn(signal)).rejects.toThrow("nobody was signed in");
    expect(kept()).toBeUndefined();
  });

  it("asks the browser again when the kept sign-in has ended, and forgets it when that knows nobody", async () => {
    const renewed = setup({
      kept: "old",
      codes: ["the-code"],
      answers: [REFUSED, { access_token: "new" }]
    });
    expect(await renewed.source.acquire(signal)).toMatchObject({ token: "new" });

    const ended = setup({
      kept: "old",
      answers: [REFUSED]
    });
    expect(await ended.source.acquire(signal)).toEqual({ kind: "signedOut" });
    expect(ended.kept()).toBeUndefined();
    expect(ended.windows).toEqual([]);
  });

  it("stays signed in through a failure of the server's", async () => {
    const { source, codeRequests, kept } = setup({
      kept: "old",
      answers: [new Response("busy", { status: 503 })]
    });
    expect(await source.acquire(signal)).toMatchObject({ kind: "unavailable" });
    expect(codeRequests).toEqual([]);
    expect(kept()).toBe("old");
  });
});
