import { describe, expect, it } from "vitest";

import { freshSession, isLiveTab, parseSession } from "./session-schema.ts";

const session = freshSession({
  origin: "http://127.0.0.1:51234",
  token: "secret",
  run: "run-1",
  title: "Code Walkthrough",
  brief: "Reply Ready.",
  liveTab: 7,
  liveWindow: 3
});

describe("the stored session", () => {
  it("reads back what the worker saved", () => {
    expect(parseSession(structuredClone(session))).toEqual(session);
    expect(session.briefing).toBe(session.brief);
    expect(session.state).toBe("opening");
  });

  it("refuses anything else, including an endpoint off this machine", () => {
    expect(parseSession(null)).toBeNull();
    expect(
      parseSession({
        ...session,
        state: "dancing"
      })
    ).toBeNull();
    expect(
      parseSession({
        ...session,
        origin: "https://evil.example"
      })
    ).toBeNull();
    expect(
      parseSession({
        ...session,
        token: ""
      })
    ).toBeNull();
  });

  it("knows its own Gemini tab", () => {
    expect(
      isLiveTab({
        session,
        tabId: 7
      })
    ).toBe(true);
    expect(
      isLiveTab({
        session,
        tabId: 8
      })
    ).toBe(false);
    expect(
      isLiveTab({
        session: null,
        tabId: 7
      })
    ).toBe(false);
    expect(
      isLiveTab({
        session,
        tabId: undefined
      })
    ).toBe(false);
  });
});
