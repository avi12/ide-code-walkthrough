// The extension's manifest, as the tests read it: only the parts they look at are checked, the rest is kept.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { z } from "zod";

import { jsonObjectSchema } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

const commandEntrySchema = z.looseObject({ command: z.string() });
const containerSchema = z.looseObject({ id: z.string() });
const viewSchema = z.looseObject({
  id: z.string(),
  visibility: z.string().optional()
});

const manifestSchema = z.looseObject({
  contributes: z.looseObject({
    commands: z.array(commandEntrySchema),
    keybindings: z.array(commandEntrySchema),
    configuration: z.looseObject({ properties: jsonObjectSchema }),
    viewsContainers: z.record(z.string(), z.array(containerSchema)),
    views: z.record(z.string(), z.array(viewSchema))
  })
});

export const manifest = manifestSchema.parse(
  JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"))
);
