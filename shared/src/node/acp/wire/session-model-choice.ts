import { z } from "zod";

import type { ModelId, SessionId } from "@/shared/src/model.ts";
import type { JsonObject } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { lenientList } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { optionalTextSchema } from "@/shared/src/text.ts";

// Switches a session to the model that was picked, in whichever of the protocol's two ways the agent offers.
import { AcpMethod } from "./acp-message.ts";

const settingValueSchema = z.object({
  value: optionalTextSchema,
  name: optionalTextSchema
});

/** An option of an ACP config setting may itself group options. */
const modelSettingSchema = z.object({
  id: optionalTextSchema,
  category: optionalTextSchema,
  currentValue: optionalTextSchema,
  options: lenientList(settingValueSchema.extend({ options: lenientList(settingValueSchema) }))
});

export type ModelSetting = z.infer<typeof modelSettingSchema>;

const sessionSchema = z.object({ configOptions: lenientList(modelSettingSchema) });

/** The setting of a session that picks its model, where it has one. */
export function modelSettingOf(session: JsonObject) {
  return sessionSchema.parse(session).configOptions.find(option => option.category === "model");
}

export function modelRequest({
  session,
  sessionId,
  model
}: {
  session: JsonObject;
  sessionId: SessionId;
  model: ModelId;
}) {
  const configId = modelSettingOf(session)?.id;
  return configId === undefined
    ? {
        method: AcpMethod.SESSION_SET_MODEL,
        params: {
          sessionId,
          modelId: model
        }
      }
    : {
        method: AcpMethod.SESSION_SET_CONFIG_OPTION,
        params: {
          sessionId,
          configId,
          value: model
        }
      };
}
