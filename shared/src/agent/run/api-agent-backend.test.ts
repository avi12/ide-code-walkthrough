import { describe, expect, it, vi } from "vitest";

import type { AgentEvent } from "@/shared/src/agent-contract.ts";
import type { ApiKey, ApiProviderId } from "@/shared/src/agent/api/api-types.ts";
import { startFakeServer } from "@/shared/src/agent/api/fake-server.ts";
import { effortById, supportedEfforts } from "@/shared/src/agent/models/efforts.ts";
import { modelSuggestions } from "@/shared/src/agent/models/model-catalog.ts";
import { brand } from "@/shared/src/brand.ts";
import type { ModelId } from "@/shared/src/model.ts";

import type { ApiConfigSource } from "./api-agent-backend.ts";
import { createApiAgentBackend } from "./api-agent-backend.ts";
import { REQUEST, runToEnd } from "./run-test-support.ts";
import { CANCELLED_MESSAGE } from "./run-transcript.ts";

function backendFor({ agent, config }: { agent: ApiProviderId; config?: Partial<ApiConfigSource> }) {
  return createApiAgentBackend({
    agent,
    config: {
      baseUrl: provider => provider.defaultBaseUrl,
      key: async () => undefined,
      model: () => undefined,
      effort: () => undefined,
      ...config
    },
    projectTools: () => ({ run: () => Promise.reject(new Error("no tools asked")) })
  });
}

describe("ApiAgentBackend", () => {
  it("answers through the transport and ends with one finished event", async () => {
    await using server = await startFakeServer({
      "/v1/chat/completions": {
        status: 200,
        body: '{"choices":[{"message":{"content":"It works."}}]}'
      }
    });
    const events = await runToEnd({
      backend: backendFor({
        agent: "openai-compatible",
        config: {
          baseUrl: () => server.baseUrl,
          model: () => brand<ModelId>("m")
        }
      })
    });
    expect(events.at(-1)).toMatchObject({
      type: "finished",
      text: "It works."
    });
    expect(events.filter(event => event.type === "finished")).toHaveLength(1);
  });

  it.each([
    ["openai-compatible", "Set OpenAI-compatible endpoint's address in Settings"],
    ["anthropic-api", "Add Anthropic API's key in Settings (or set ANTHROPIC_API_KEY)"]
  ] as const)("says what %s is missing", async (agent, message) => {
    expect(await runToEnd({ backend: backendFor({ agent }) })).toEqual([
      {
        type: "failed",
        message
      }
    ]);
  });

  it("fails once when cancelled", async () => {
    const backend = backendFor({
      agent: "anthropic-api",
      config: {
        key: async () => brand<ApiKey>("k")
      }
    });
    const events: AgentEvent[] = [];
    const run = backend.start({
      request: REQUEST,
      onEvent: event => events.push(event)
    });
    run.cancel();
    await vi.waitFor(() => expect(events.at(-1)?.type).toBe("failed"));
    expect(events).toMatchObject([
      { type: "session" },
      {
        type: "failed",
        message: CANCELLED_MESSAGE
      }
    ]);
  });
});

describe("efforts and models", () => {
  it("lists efforts per agent", () => {
    expect(supportedEfforts("claude")).toEqual(["low", "medium", "high", "xhigh", "max"]);
    expect(supportedEfforts("anthropic-api")).toEqual(["low", "medium", "high", "max"]);
    expect(supportedEfforts("openai-api")).toEqual(["low", "medium", "high"]);
    expect(supportedEfforts("ollama")).toEqual([]);
    expect(effortById("high")).toBe("high");
    expect(effortById("nope")).toBeUndefined();
  });

  it("suggests fixed models, and discovered ones only for local or custom servers", () => {
    const listed = [brand<ModelId>("found")];
    function suggested({ agent, discovered }: { agent: ApiProviderId; discovered: ModelId[] | undefined }) {
      return modelSuggestions({
        agent,
        local: () => [],
        discovered: () => discovered
      });
    }
    expect(
      suggested({
        agent: "anthropic-api",
        discovered: listed
      })
    ).toHaveLength(3);
    expect(
      suggested({
        agent: "openai-api",
        discovered: listed
      })
    ).toHaveLength(2);
    expect(
      suggested({
        agent: "ollama",
        discovered: undefined
      })
    ).toEqual([]);
    expect(
      suggested({
        agent: "ollama",
        discovered: listed
      })
    ).toEqual(["found"]);
  });
});
