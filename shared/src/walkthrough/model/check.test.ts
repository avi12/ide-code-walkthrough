import { describe, expect, it } from "vitest";
import { z } from "zod";

import { acpConfigSchema, acpMessageSchema } from "@/shared/src/walkthrough/contracts/acp.ts";
import {
  anthropicMessageRequestSchema,
  openaiChatRequestSchema
} from "@/shared/src/walkthrough/contracts/agent-api.ts";
import { toolCallSchema } from "@/shared/src/walkthrough/contracts/agent-blocks.ts";
import { savedChatSchema } from "@/shared/src/walkthrough/contracts/saved-chat.ts";

import { checkJson, checkValue } from "./schemas.ts";

describe("schemas", () => {
  it("errors point at the offending value", () => {
    const result = checkJson({
      schema: savedChatSchema,
      json: '[{"id": "x", "role": "user", "text": "t"}]'
    });
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringMatching(/^\/0\/id: /)
    });
  });

  it("text that is not JSON is invalid", () => {
    const result = checkJson({
      schema: acpConfigSchema,
      json: "{nope"
    });
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("not JSON")
    });
  });

  it("a tool call needs the fields its tool needs", () => {
    function isAccepted(value: unknown) {
      return toolCallSchema.safeParse(value).success;
    }
    expect(isAccepted({ tool: "list" })).toBe(true);
    expect(
      isAccepted({
        tool: "read",
        path: "a"
      })
    ).toBe(true);
    expect(
      isAccepted({
        tool: "grep",
        pattern: "x"
      })
    ).toBe(true);
    expect(isAccepted({ tool: "read" })).toBe(false);
    expect(
      isAccepted({
        tool: "grep",
        pattern: ""
      })
    ).toBe(false);
    expect(isAccepted({ tool: "delete" })).toBe(false);
  });

  it("long violation lists are summarized", () => {
    const result = checkValue({
      schema: z.array(z.number()),
      value: Array.from({ length: 7 }, () => "bad")
    });
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("and 2 more")
    });
  });

  it.each([
    [
      "acp-message",
      acpMessageSchema,
      {
        jsonrpc: "2.0",
        id: 1,
        result: null
      },
      true
    ],
    [
      "acp-message",
      acpMessageSchema,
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
      acpMessageSchema,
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
      acpMessageSchema,
      {
        jsonrpc: "2.0",
        method: "session/update"
      },
      true
    ],
    [
      "openai-chat-request",
      openaiChatRequestSchema,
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
      anthropicMessageRequestSchema,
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
    ]
  ] as const)("%s reads case %# as expected", (_name, schema, value, isValid) => {
    expect(
      checkValue({
        schema,
        value
      }).ok
    ).toBe(isValid);
  });
});
