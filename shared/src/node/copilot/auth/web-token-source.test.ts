import { describe, expect, it } from "vitest";

import type { CodeRequest } from "./authorization-code.ts";
import { createWebTokenSource } from "./web-token-source.ts";
import type { MicrosoftSignIn } from "./web-token-source.ts";

const { signal } = new AbortController();

/** Microsoft's server, answering in turn, with what it was asked. */
function setup({ answers, kept, code }: { answers: object[]; kept?: string; code?: string }) {
  const asked: Record<string, string>[] = [];
  const codeRequests: CodeRequest[] = [];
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
      return Promise.resolve(code);
    },
    fetch(_url, options) {
      asked.push(Object.fromEntries(new URLSearchParams(String(options?.body))));
      return Promise.resolve(Response.json(answers.shift()));
    }
  });
  return {
    source,
    asked,
    codeRequests,
    kept: () => signIn?.refreshToken
  };
}

describe("signing in at Microsoft's server", () => {
  it("exchanges the browser's code once, and keeps what the next token is asked with", async () => {
    const { source, asked, codeRequests, kept } = setup({
      code: "the-code",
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
    expect(await source.acquire(signal)).toEqual({
      kind: "acquired",
      token: "first"
    });
    expect(new URL(codeRequests[0]?.url ?? "").searchParams.get("prompt")).toBe("none");
    expect(asked[0]).toMatchObject({
      grant_type: "authorization_code",
      code: "the-code"
    });
    expect(await source.acquire(signal)).toMatchObject({ token: "second" });
    expect(asked[1]).toMatchObject({
      grant_type: "refresh_token",
      refresh_token: "r1"
    });
    expect(codeRequests).toHaveLength(1);
    expect(kept()).toBe("r2");
  });

  it("asks the browser again when the kept sign-in has ended", async () => {
    const { source, codeRequests } = setup({
      kept: "old",
      code: "the-code",
      answers: [{ error: "invalid_grant" }, { access_token: "new" }]
    });
    expect(await source.acquire(signal)).toMatchObject({ token: "new" });
    expect(codeRequests).toHaveLength(1);
  });

  it("has no token when nobody is signed in", async () => {
    const { source, asked } = setup({ answers: [] });
    expect(await source.acquire(signal)).toMatchObject({ kind: "unavailable" });
    expect(asked).toEqual([]);
  });
});
