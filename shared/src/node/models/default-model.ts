import { z } from "zod";

import type { ListedModel } from "@/shared/src/agent/models/model-catalog.ts";
// The model a tool answers with when none is asked for, as the tool itself tells it.
import type { ModelId } from "@/shared/src/model.ts";
import { modelSettingOf } from "@/shared/src/node/acp/wire/session-model-choice.ts";
import type { ModelSetting } from "@/shared/src/node/acp/wire/session-model-choice.ts";
import type { JsonObject } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { lenientList, lenientObject } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { optionalTextSchema } from "@/shared/src/text.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";

export interface DefaultModel {
  readonly id: ModelId;
  /** The tool's own name for it, where it gives one. */
  readonly name?: string | undefined;
  /** Every model its session offers, for a tool that lists them nowhere else. */
  readonly offered?: readonly ListedModel[];
}

export function defaultModelOf({ id, name }: { id: string | undefined; name?: string | undefined }) {
  const model = modelId(id?.trim() ?? "");
  return (
    model === undefined
      ? undefined
      : {
          id: model,
          name
        }
  ) satisfies DefaultModel | undefined;
}

const sessionModelsSchema = z.object({
  models: lenientObject({
    currentModelId: optionalTextSchema,
    availableModels: lenientList(
      z.object({
        modelId: optionalTextSchema,
        name: optionalTextSchema
      })
    )
  })
});

/** The options of a config setting, with the grouped ones taken out of their groups. */
function optionsOf(setting: ModelSetting) {
  return setting.options.flatMap(option =>
    (option.options.length > 0 ? option.options : [option]).map(({ value, name }) => ({
      id: value,
      name
    }))
  );
}

/** What a session says of its models: in its `model` config setting, else in its list of models. */
function sessionModelsOf(session: JsonObject) {
  const setting = modelSettingOf(session);
  const { models } = sessionModelsSchema.parse(session);
  const available = models?.availableModels ?? [];
  return {
    current: setting?.currentValue ?? models?.currentModelId,
    entries:
      setting === undefined
        ? available.map(({ modelId: id, name }) => ({
            id,
            name
          }))
        : optionsOf(setting)
  };
}

/** The model a new ACP session is on. */
export function parseSessionModel(session: JsonObject) {
  const { current, entries } = sessionModelsOf(session);
  return defaultModelOf({
    id: current,
    name: entries.find(({ id }) => id === current)?.name
  });
}

/** The models a new ACP session can be switched to. */
export function parseSessionModels(session: JsonObject) {
  return sessionModelsOf(session).entries.flatMap(entry => {
    const id = modelId(entry.id ?? "");
    if (id === undefined) {
      return [];
    }

    return [
      {
        id,
        name: entry.name,
        isListed: true
      } satisfies ListedModel
    ];
  });
}
