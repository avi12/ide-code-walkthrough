import { describe, expect, it } from "vitest";

import type { AgentEvent, AgentRequest } from "@/shared/src/agent-contract.ts";

import type { ApiConfigSource } from "./api-agent-backend.ts";
import { ApiAgentBackend } from "./api-agent-backend.ts";
import { baseUrl, requireApiProvider } from "./api/api-types.ts";
import { testKey, testModel, withServer } from "./api/fake-server.ts";
import { effortById, supportedEfforts } from "./efforts.ts";
import { modelSuggestions } from "./model-catalog.ts";

const REQUEST: AgentRequest = {
  projectRoot: "/p",
  prompt: "How does it work?",
  resumeSessionId: undefined,
  model: undefined,
  effort: undefined
};

function runToEnd(backend: ApiAgentBackend, request: AgentRequest): Promise<AgentEvent[]> {
  return new Promise(resolve => {
    const events: AgentEvent[] = [];
    backend.start(request, event => {
      events.push(event);

      if (event.type === "finished" || event.type === "failed") {
        resolve(events);
      }
    });
  });
}

function backendFor(config: ApiConfigSource): ApiAgentBackend {
  return new ApiAgentBackend("openai-compatible", {
    config,
    projectTools: () => ({
      run: async call => ({
        call,
        progress: "x",
        text: "y"
      })
    })
  });
}

describe("ApiAgentBackend", () => {
  it("answers through the transport and ends with one finished event", async () => {
    const reply = {
      status: 200,
      body: '{"choices":[{"message":{"content":"It works."}}]}'
    };
    await withServer({ "/v1/chat/completions": reply }, async server => {
      const backend = backendFor({
        baseUrl: () => server.baseUrl,
        key: async () => undefined,
        model: () => testModel("m"),
        effort: () => undefined
      });
      const events = await runToEnd(backend, REQUEST);
      const last = events.at(-1);
      expect(last?.type).toBe("finished");
      expect(last).toMatchObject({
        type: "finished",
        text: "It works."
      });
      expect(events.filter(event => event.type === "finished")).toHaveLength(1);
    });
  });

  it("fails without an address, and without a key where one is required", async () => {
    const noAddress = backendFor({
      baseUrl: () => undefined,
      key: async () => undefined,
      model: () => undefined,
      effort: () => undefined
    });
    expect((await runToEnd(noAddress, REQUEST)).at(-1)).toEqual({
      type: "failed",
      message: "Set OpenAI-compatible endpoint's address in Settings"
    });
    const noKey = new ApiAgentBackend("anthropic-api", {
      config: {
        baseUrl: provider => provider.defaultBaseUrl,
        key: async () => undefined,
        model: () => undefined,
        effort: () => undefined
      },
      projectTools: () => ({
        run: async call => ({
          call,
          progress: "x",
          text: "y"
        })
      })
    });
    expect((await runToEnd(noKey, REQUEST)).at(-1)).toEqual({
      type: "failed",
      message: "Add Anthropic API's key in Settings (or set ANTHROPIC_API_KEY)"
    });
  });

  it("fails once when cancelled", async () => {
    await withServer({}, async server => {
      const backend = new ApiAgentBackend("anthropic-api", {
        config: {
          baseUrl: () => baseUrl(server.origin),
          key: async () => testKey("k"),
          model: () => undefined,
          effort: () => undefined
        },
        projectTools: () => ({
          run: async call => ({
            call,
            progress: "x",
            text: "y"
          })
        })
      });
      const events = new Promise<AgentEvent[]>(resolve => {
        const seen: AgentEvent[] = [];
        const run = backend.start(REQUEST, event => {
          seen.push(event);

          if (event.type === "failed" || event.type === "finished") {
            resolve(seen);
          }
        });
        run.cancel();
      });
      expect((await events).at(-1)?.type).toBe("failed");
    });
  });

  it("knows its provider", () => {
    expect(requireApiProvider("ollama").isLocal).toBe(true);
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
    const discovered = [requireApiProvider("ollama").defaultModel].flatMap(model => model ?? []);
    expect(modelSuggestions("claude", () => discovered)).toHaveLength(3);
    expect(modelSuggestions("ollama", () => undefined)).toEqual([]);
    expect(modelSuggestions("ollama", () => discovered)).toBe(discovered);
    expect(modelSuggestions("openai-api", () => discovered)).toHaveLength(2);
  });
});
