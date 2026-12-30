import type { EditorAgentId } from "@/shared/src/agent-contract.ts";
import type { ProjectTools } from "@/shared/src/agent/run/api-agent-backend.ts";
import { createTextToolBackend } from "@/shared/src/agent/run/api-agent-backend.ts";
import type { ConversationMemory } from "@/shared/src/agent/run/conversation-memory.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { sessionId } from "@/shared/src/walkthrough/index.ts";

import type { EditorModels } from "./editor-models.ts";

/** One vendor's editor models as an agent. */
export function createEditorModelBackend({
  agent,
  models,
  projectTools,
  memory
}: {
  agent: EditorAgentId;
  models: EditorModels;
  projectTools: (projectRoot: string) => ProjectTools;
  memory: ConversationMemory;
}) {
  return createTextToolBackend({
    agent,
    memory,
    projectTools,
    async prepare(request) {
      const model = await models.find({
        agent,
        model: request.model
      });
      if (model === undefined) {
        throw new Error(translate("editor_model_missing", request.model ?? models.vendorName(agent) ?? agent));
      }

      return {
        serviceName: model.name,
        transport: model.transport,
        session: request.resumeSessionId ?? sessionId(crypto.randomUUID())
      };
    }
  });
}
