// Writes the extension's localization files from the shared catalog (`bun run i18n:generate` in this folder, after
// editing a `vs_` key or the menu template); a test fails when a file is stale.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { generatedFiles, TEMPLATE_FILE } from "@/visualstudio/host/src/localization/render.ts";

const VISUAL_STUDIO = fileURLToPath(new URL("../..", import.meta.url));

const template = readFileSync(join(VISUAL_STUDIO, TEMPLATE_FILE), "utf8");
for (const { path, text } of generatedFiles(template)) {
  const file = join(VISUAL_STUDIO, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}
