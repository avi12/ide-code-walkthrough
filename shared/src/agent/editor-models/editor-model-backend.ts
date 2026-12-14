import type { EditorAgentId } from "@/shared/src/agent-contract.ts";
import { AgentEventType } from "@/shared/src/agent-contract.ts";
import type { RunControls } from "@/shared/src/agent/run/agent-run.ts";
import type { ProjectTools } from "@/shared/src/agent/run/api-agent-backend.ts";
import { createTextToolBackend, runTextToolTurn } from "@/shared/src/agent/run/api-agent-backend.ts";
import type { ConversationMemory } from "@/shared/src/agent/run/conversation-memory.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { sessionId } from "@/shared/src/walkthrough/index.ts";

import type { EditorModels } from "./editor-models.ts";

export interface EditorModelDependencies {
  readonly models: EditorModels;
  readonly projectTools: (projectRoot: string) => ProjectTools;
  /** What outlives a run: the earlier turns of each conversation, replayed by follow-ups. */
  readonly memory: ConversationMemory;
}

/**
 * One vendor's editor models as an agent. The model only gets text, so the text tool agent runs the read-only tools for it,
 * as for the APIs.
 */
export function createEditorModelBackend({
  agent,
  models,
  projectTools,
  memory
}: EditorModelDependencies & { readonly agent: EditorAgentId }) {
  return createTextToolBackend({
    agent,
    memory,
    async execute(controls: RunControls) {
      const { request, deliver } = controls;
      const model = await models.find({
        agent,
        model: request.model
      });
      if (model === undefined) {
        deliver({
          type: AgentEventType.FAILED,
          message: translate("editor_model_missing", request.model ?? models.vendorName(agent) ?? agent)
        });
        return;
      }

      await runTextToolTurn({
        controls,
        serviceName: model.name,
        transport: model.transport,
        tools: projectTools(request.projectRoot),
        memory,
        session: request.resumeSessionId ?? sessionId(crypto.randomUUID())
      });
    }
  });
}
