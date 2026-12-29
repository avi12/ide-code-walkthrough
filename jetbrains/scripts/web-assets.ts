import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname } from "node:path";

import { repositoryPath } from "@/jetbrains/scripts/aliases.ts";
import {
  CODICONS,
  effortArt,
  ICON_FOLDER,
  ON_PRIMARY_COLOR,
  PRIMARY_ICONS
} from "@/jetbrains/src/view/art/icon-art.ts";
import { themedArt } from "@/jetbrains/src/view/art/themed-art.ts";

/** The folder the plugin carries as its resources. */
export const PUBLIC_FOLDER = repositoryPath("jetbrains/public");

/** The files outside this module that the assets are made from: an edit to one means writing them again. */
export const ASSET_SOURCES = [
  "jetbrains/src/view/art/icon-art.ts",
  "jetbrains/src/view/art/themed-art.ts",
  "shared/src/page/output-icons.ts",
  "shared/src/page/themed-icon.ts",
  "shared/src/page/effort-icons.ts"
].map(repositoryPath);

const CODICON_SOURCES = `${dirname(createRequire(import.meta.url).resolve("@vscode/codicons/package.json"))}/src/icons`;

function codiconArt() {
  return Promise.all(
    Object.values(CODICONS).map(async ({ file, codicon }) => {
      const source = await readFile(`${CODICON_SOURCES}/${codicon}.svg`, "utf8");
      return {
        file,
        content: source.replace("currentColor", ON_PRIMARY_COLOR)
      };
    })
  );
}

/** Writes the icons; nothing is removed first. */
export async function writeWebAssets() {
  await mkdir(`${PUBLIC_FOLDER}/${ICON_FOLDER}`, { recursive: true });
  const art = [...effortArt(), ...Object.values(PRIMARY_ICONS), ...themedArt(), ...(await codiconArt())];
  for (const { file, content } of art) {
    await writeFile(`${PUBLIC_FOLDER}/${ICON_FOLDER}/${file}`, content);
  }
}

if (import.meta.main) {
  await writeWebAssets();
}
