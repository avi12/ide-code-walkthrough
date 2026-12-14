import type { ConfigKey, ConfigReader, ConfigWriter } from "@ide-code-walkthrough/shared/settings";
import { z } from "zod";

/** The one settings document: every `codeWalkthrough` key by its name, as the VS Code configuration spells them. */
export const configSchema = z.object({
  values: z.record(z.string(), z.unknown()).default({})
});
export type ConfigValues = Readonly<z.infer<typeof configSchema>>;

/** What the config ports need of the IDE's typed settings object. */
export interface ValuesStore {
  get(): ConfigValues;
  set(change: ConfigValues): void;
}

/** The settings model's reader and writer over a values store, so the settings logic is the VS Code one. */
export function configPorts(store: ValuesStore) {
  return {
    reader: {
      get: (key: ConfigKey) => store.get().values[key]
    } satisfies ConfigReader,
    writer: {
      update(key, value) {
        store.set({
          values: {
            ...store.get().values,
            [key]: value
          }
        });
        return Promise.resolve();
      }
    } satisfies ConfigWriter
  };
}
