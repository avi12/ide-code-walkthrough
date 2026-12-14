// The model a tool's own settings file names.
import { z } from "zod";

import { optionalTextSchema } from "@/shared/src/text.ts";

/** Claude Code's word for leaving the choice to itself, which names no model. */
const UNNAMED = "default";

const settingsSchema = z.object({ model: optionalTextSchema });

export function parseJsonModelSetting(content: string) {
  const model = settingsSchema.safeParse(JSON.parse(content)).data?.model;
  return model === UNNAMED ? undefined : model;
}

/** The `model` of a TOML file's top level, which ends at its first table. */
export function parseTomlModelSetting(content: string) {
  const [topLevel = ""] = content.split(/^\s*\[/m);
  return /^\s*model\s*=\s*(["'])(?<model>.+?)\1/m.exec(topLevel)?.groups?.["model"];
}
