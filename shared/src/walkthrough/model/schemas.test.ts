import { describe, expect, it } from "vitest";

import { SCHEMA_NAMES, validate, validateJson, violationIndexUnder, violationSummary } from "./schemas.ts";

describe("schemas", () => {
  it("every schema and rejects a number at the root", () => {
    expect(SCHEMA_NAMES.length).toBe(14);
    for (const name of SCHEMA_NAMES) {
      expect(
        validateJson({
          name,
          json: "42"
        }).kind,
        `${name} accepted 42`
      ).toBe("invalid");
    }
  });

  it("errors point at the offending value", () => {
    const result = validateJson({
      name: "walkthrough",
      json: '{"steps": [{"file": "a.kt", "startLine": 1, "title": "t"}]}'
    });
    if (result.kind !== "invalid") {
      throw new Error("expected invalid");
    }

    expect(
      result.errors.map(error =>
        violationIndexUnder({
          error,
          prefix: "/steps"
        })
      )
    ).toEqual([0]);
    expect(violationSummary({ errors: result.errors }).startsWith("/steps/0")).toBe(true);
  });

  it("text that is not JSON is invalid", () => {
    const result = validateJson({
      name: "page-message",
      json: "{nope"
    });
    expect(
      result.kind === "invalid" &&
        violationSummary({
          errors: result.errors
        }).includes("not JSON")
    ).toBe(true);
  });

  it("a tool call needs the fields its tool needs", () => {
    function kind(value: unknown) {
      return validate({
        name: "tool-calls",
        value
      }).kind;
    }
    expect(
      kind([
        { tool: "list" },
        {
          tool: "read",
          path: "a"
        },
        {
          tool: "grep",
          pattern: "x"
        }
      ])
    ).toBe("valid");
    expect(kind([{ tool: "read" }])).toBe("invalid");
    expect(
      kind([
        {
          tool: "grep",
          pattern: ""
        }
      ])
    ).toBe("invalid");
    expect(kind([{ tool: "delete" }])).toBe("invalid");
  });

  it("long violation lists are summarized", () => {
    const errors = Array.from({ length: 7 }, (_, index) => ({
      pointer: `/${index}`,
      message: "bad"
    }));
    expect(violationSummary({ errors })).toContain("and 2 more");
  });

  it.each([
    [
      "acp-message",
      {
        jsonrpc: "2.0",
        id: 1,
        result: null
      },
      true
    ],
    [
      "acp-message",
      {
        jsonrpc: "2.0",
        id: 1,
        result: {},
        error: {
          code: 1,
          message: "m"
        }
      },
      false
    ],
    [
      "acp-message",
      {
        jsonrpc: "2.0",
        id: 1,
        method: "m",
        result: {}
      },
      false
    ],
    [
      "acp-message",
      {
        jsonrpc: "2.0",
        method: "session/update"
      },
      true
    ],
    [
      "openai-chat-request",
      {
        model: "m",
        messages: [
          {
            role: "user",
            content: ""
          }
        ],
        extra: 1
      },
      false
    ],
    [
      "anthropic-message-request",
      {
        model: "m",
        max_tokens: 1e20,
        messages: [
          {
            role: "user",
            content: "c"
          }
        ]
      },
      true
    ],
    [
      "page-message",
      {
        type: "goTo",
        turn: 1,
        stepIndex: -1
      },
      false
    ]
  ] as const)("%s reads %j as %s", (name, value, isValid) => {
    expect(
      validate({
        name,
        value
      }).kind === "valid"
    ).toBe(isValid);
  });
});
