// The language models the editor itself offers (VS Code's Chat models), one agent per vendor.
import type { ChatTransport } from "@/shared/src/agent-contract.ts";
import { editorAgentId, editorVendorOf } from "@/shared/src/agent-contract.ts";
import type { AgentId, EditorAgentId } from "@/shared/src/agent-contract.ts";
import type { ListedModel } from "@/shared/src/agent/models/model-catalog.ts";
import type { ModelId } from "@/shared/src/model.ts";

/** The model the Chat panel picks by itself, which answers when none is picked here. */
const AUTO_MODEL_ID = "auto";

export interface EditorModel {
  readonly vendor: string;
  readonly vendorName: string;
  readonly id: ModelId;
  readonly name: string;
  readonly transport: ChatTransport;
  /** The one the Chat panel starts with. */
  readonly isDefault?: boolean;
}

/** The editor's side: its models as of now, and word of when they change. */
export interface EditorModelSource {
  models(): Promise<readonly EditorModel[]>;
  onChange(listener: () => void): { dispose(): void };
}

/** Does nothing, until there is a source to read again. */
function noop() {}

/** Whether `model` is the one the Chat panel picks by itself. */
function isAutoModel(model: EditorModel) {
  return model.id === AUTO_MODEL_ID;
}

/** The editor's models as last listed; `listed` and `defaultOf` never wait. */
export function createEditorModels() {
  let current: EditorModelSource | undefined;
  let models: readonly EditorModel[] = [];
  let reading: Promise<void> = Promise.resolve();
  let readAgain: () => void = noop;

  function modelsOf(agent: AgentId) {
    const vendor = editorVendorOf(agent);
    return vendor === undefined ? [] : models.filter(model => model.vendor === vendor);
  }

  async function read(source: EditorModelSource) {
    try {
      const listed = await source.models();
      if (current === source) {
        models = listed;
      }
    } catch (error) {
      console.warn("Could not list the editor's language models:", error);
    }
  }

  function defaultOf(agent: AgentId) {
    const candidates = modelsOf(agent);
    return candidates.find(model => model.isDefault) ?? candidates.find(isAutoModel) ?? candidates[0];
  }

  return {
    /** Follows `source` until disposed; `onChange` is told each time the list was read anew. */
    connect({ source, onChange }: { source: EditorModelSource; onChange: () => void }) {
      current = source;
      function readNow() {
        reading = read(source).then(onChange);
      }
      const watch = source.onChange(readNow);
      readAgain = readNow;
      readNow();
      return {
        dispose() {
          watch.dispose();

          if (current === source) {
            current = undefined;
            models = [];
          }
        }
      };
    },
    /** Lists the models anew, for what the editor does not announce, such as a model the user hid. */
    refresh() {
      if (current !== undefined) {
        readAgain();
      }
    },
    agents: () => [...new Set(models.map(model => editorAgentId(model.vendor)))] satisfies readonly EditorAgentId[],
    vendorName: (agent: AgentId) => modelsOf(agent)[0]?.vendorName ?? editorVendorOf(agent),
    listed: (agent: AgentId) =>
      modelsOf(agent).map(
        ({ id, name }) =>
          ({
            id,
            name,
            isListed: true
          }) satisfies ListedModel
      ),
    defaultOf,
    /** The model asked for, or the vendor's default; waits for a list that is still being read. */
    async find({ agent, model }: { agent: AgentId; model: ModelId | undefined }) {
      await reading;
      return model === undefined ? defaultOf(agent) : modelsOf(agent).find(candidate => candidate.id === model);
    }
  };
}

/** The editor's models, as one set of closures. */
export type EditorModels = ReturnType<typeof createEditorModels>;

export const sharedEditorModels = createEditorModels();
