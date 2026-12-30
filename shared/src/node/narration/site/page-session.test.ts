import { describe, expect, it } from "vitest";

import { fakeSession } from "@/shared/src/testing/fake-session.ts";

import { pageSession } from "./page-session.ts";

function sessionIn(reply: unknown) {
  const { session } = fakeSession({ answer: () => new Response("asked outside the page") });
  return pageSession({
    session,
    tab: {
      evaluate: expression => Promise.resolve(expression === "location.origin" ? session.origin : reply)
    }
  });
}

describe("asking a site from its own page", () => {
  it("answers as a request outside the page does", async () => {
    const session = await sessionIn({
      status: 403,
      headers: [["cf-mitigated", "challenge"]],
      body: "Just a moment"
    });
    const response = await session.request({ path: "/api" });
    expect(response.status).toBe(403);
    expect(response.headers.get("cf-mitigated")).toBe("challenge");
    expect(await response.text()).toBe("Just a moment");
  });

  it("says so when the page gave no answer", async () => {
    const session = await sessionIn(undefined);
    await expect(session.request({ path: "/api" })).rejects.toThrow("didn't answer");
  });
});
