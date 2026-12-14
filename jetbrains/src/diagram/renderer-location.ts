import { rendererFileName } from "@/shared/src/node/diagram/renderer-process.ts";

/** Where the build puts the renderer inside the plugin's `public/` folder (`scripts/build-web.ts`). */
export const RENDERER_FOLDER = "native";

/** The renderer's path inside `public/`, which `runtime.getURL` makes absolute at run time. */
export function rendererPublicPath() {
  return `${RENDERER_FOLDER}/${rendererFileName(process.platform)}` satisfies string;
}
