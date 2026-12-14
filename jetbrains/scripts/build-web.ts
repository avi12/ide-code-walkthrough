import { rm } from "node:fs/promises";

import { PUBLIC_FOLDER, writeWebAssets } from "@/jetbrains/scripts/web-assets.ts";
import { RENDERER_FOLDER } from "@/jetbrains/src/diagram/renderer-location.ts";
import { installRenderer } from "@/shared/scripts/build-renderer.ts";

await rm(PUBLIC_FOLDER, {
  recursive: true,
  force: true
});

await writeWebAssets();

// The diagram renderer is a native binary, so the plugin carries one built for the machine that builds it
await installRenderer(`${PUBLIC_FOLDER}/${RENDERER_FOLDER}`);
