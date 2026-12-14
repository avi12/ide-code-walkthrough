// Writes the extension's localization files from the shared catalog (`bun run i18n:generate` in this folder, after
// editing a `vs_` key or the menu template); `--check` fails when a file is stale instead of writing it.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { generatedFiles, TEMPLATE_FILE } from "@/visualstudio/host/src/localization/render.ts";

const VISUAL_STUDIO = fileURLToPath(new URL("../..", import.meta.url));
const IS_CHECK = process.argv.includes("--check");

function currentText(file: string) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

const template = readFileSync(join(VISUAL_STUDIO, TEMPLATE_FILE), "utf8");
const stale: string[] = [];
for (const { path, text } of generatedFiles(template)) {
  const file = join(VISUAL_STUDIO, path);
  if (currentText(file) === text) {
    continue;
  }

  stale.push(path);

  if (!IS_CHECK) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
}

const hasStale = IS_CHECK && stale.length > 0;
if (hasStale) {
  process.stderr.write(`Stale (run bun run i18n:generate in visualstudio/host):\n${stale.join("\n")}\n`);
  process.exit(1);
}
