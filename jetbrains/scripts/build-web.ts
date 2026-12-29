import { rm } from "node:fs/promises";

import { PUBLIC_FOLDER, writeWebAssets } from "@/jetbrains/scripts/web-assets.ts";
import { RENDERER_FOLDER } from "@/jetbrains/src/diagram/renderer-location.ts";
import { installNativeParts, NativePart } from "@/shared/scripts/build-renderer.ts";

await rm(PUBLIC_FOLDER, {
  recursive: true,
  force: true
});

await writeWebAssets();

// Native programs, so the plugin carries those built for the machine that builds it. The IDE's own Java plays the clips
await installNativeParts({
  folder: `${PUBLIC_FOLDER}/${RENDERER_FOLDER}`,
  parts: [NativePart.RENDERER, NativePart.SPEECH]
});
