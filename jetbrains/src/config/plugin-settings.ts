import { CONFIG_SECTION } from "@ide-code-walkthrough/shared/settings";
import { defineSettings } from "intellij-svelte/settings";

import { configPorts, configSchema } from "@/jetbrains/src/config/config-ports.ts";

let settings: ReturnType<typeof create> | undefined;

function create() {
  return defineSettings({
    schema: configSchema,
    key: CONFIG_SECTION
  });
}

/** The IDE's settings object, made on first use so importing this module does no work. */
export function pluginSettings() {
  settings ??= create();
  return settings;
}

/** The reader and writer over the IDE's settings object. */
export function pluginConfig() {
  return configPorts(pluginSettings());
}
