import { bridge } from "intellij-svelte/bridge";

/** The plugin's own folders, where the IDE keeps its: they outlast a session and a plugin update. */
export async function pluginFolders() {
  const system = await bridge.call({
    kind: "static",
    class: "com.intellij.openapi.application.PathManager",
    member: "getSystemPath",
    args: []
  });
  const folder = String(system).replaceAll("\\", "/");
  return {
    /** The downloaded logos, a cache. */
    logos: `${folder}/code-walkthrough-logos`,
    /** The speech model voice typing downloads on first use. */
    speech: `${folder}/code-walkthrough-speech`
  };
}
