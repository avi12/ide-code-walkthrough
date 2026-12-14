import { describe, expect, it } from "vitest";

import { editorAgentId, parseAgentId } from "@/shared/src/agent-contract.ts";
import type { AgentEvent } from "@/shared/src/agent-contract.ts";
import { createConversationMemory } from "@/shared/src/agent/run/conversation-memory.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";

import { createEditorModelBackend } from "./editor-model-backend.ts";
import { createEditorModels } from "./editor-models.ts";
import type { EditorModel } from "./editor-models.ts";
import { editorVendorNames } from "./vendor-names.ts";

const AGENT = editorAgentId("copilot");

function model({ id, reply = "done" }: { id: string; reply?: string }) {
  const known = modelId(id);
  if (known === undefined) {
    throw new Error(id);
  }

  return {
    vendor: "copilot",
    vendorName: "Copilot",
    id: known,
    name: id.toUpperCase(),
    transport: {
      ask: () =>
        Promise.resolve({
          type: "answered",
          text: reply,
          conversation: undefined
        })
    }
  } satisfies EditorModel;
}

function connected(list: () => readonly EditorModel[]) {
  const models = createEditorModels();
  const listeners: (() => void)[] = [];
  models.connect({
    source: {
      models: () => Promise.resolve(list()),
      onChange(listener) {
        listeners.push(listener);
        return { dispose() {} };
      }
    },
    onChange() {}
  });
  return {
    models,
    change() {
      for (const listener of listeners) {
        listener();
      }
    }
  };
}

describe("EditorModels", () => {
  it("offers one agent per vendor, answering with Auto unless a model is picked", async () => {
    const { models } = connected(() => [model({ id: "gpt" }), model({ id: "auto" })]);

    expect(
      (
        await models.find({
          agent: AGENT,
          model: undefined
        })
      )?.name
    ).toBe("AUTO");
    expect(models.agents()).toEqual([AGENT]);
    expect(parseAgentId(AGENT)).toBe(AGENT);
  });

  it("reads the list anew when the editor says it changed", async () => {
    let list: readonly EditorModel[] = [];
    const { models, change } = connected(() => list);
    list = [model({ id: "gpt" })];
    change();

    expect(
      (
        await models.find({
          agent: AGENT,
          model: undefined
        })
      )?.name
    ).toBe("GPT");
  });

  it("answers a question through the picked model", async () => {
    const { models } = connected(() => [
      model({
        id: "gpt",
        reply: "the answer"
      })
    ]);
    const backend = createEditorModelBackend({
      agent: AGENT,
      models,
      memory: createConversationMemory(),
      projectTools: () => ({ run: () => Promise.reject(new Error("no tools asked")) })
    });
    const finished = await new Promise<AgentEvent>(resolve => {
      backend.start({
        request: {
          projectRoot: "/work",
          prompt: "why",
          resumeSessionId: undefined,
          model: undefined,
          effort: undefined
        },
        onEvent(event) {
          if (event.type === "finished" || event.type === "failed") {
            resolve(event);
          }
        }
      });
    });

    expect(finished).toMatchObject({
      type: "finished",
      text: "the answer"
    });
  });
});

describe("editorVendorNames", () => {
  it("reads one vendor or a list, and skips other manifests", () => {
    const names = editorVendorNames([
      {
        contributes: {
          languageModelChatProviders: {
            vendor: "one",
            displayName: "One"
          }
        }
      },
      {
        contributes: {
          languageModelChatProviders: [
            {
              vendor: "two",
              displayName: "Two"
            }
          ]
        }
      },
      {
        contributes: {}
      }
    ]);

    expect([...names]).toEqual([
      ["one", "One"],
      ["two", "Two"]
    ]);
  });
});
