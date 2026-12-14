// The plugin's own folders, where the IDE keeps its: they outlast a session and a plugin update.
import { bridge } from "intellij-svelte/bridge";

const LOGO_FOLDER_NAME = "code-walkthrough-logos";
const SPEECH_FOLDER_NAME = "code-walkthrough-speech";

async function systemFolder() {
  const system = await bridge.call({
    kind: "static",
    class: "com.intellij.openapi.application.PathManager",
    member: "getSystemPath",
    args: []
  });
  return String(system).replaceAll("\\", "/");
}

/** The downloaded logos, a cache. */
export async function logoCacheFolder() {
  return `${await systemFolder()}/${LOGO_FOLDER_NAME}`;
}

/** The speech model voice typing downloads on first use. */
export async function speechModelFolder() {
  return `${await systemFolder()}/${SPEECH_FOLDER_NAME}`;
}
