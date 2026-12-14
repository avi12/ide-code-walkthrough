import { send } from "@/vscode/utils/page/host.ts";
import { createRemoteClipHost } from "@/vscode/utils/page/remote-clip-host.ts";

/** The extension host plays the narration; the page asks it to and follows what it reports. */
export const remoteClipHost = createRemoteClipHost({ send });

/** What a VS Code page hands the step session: its host for the messages, and the host's own audio. */
export const pageHost = {
  send,
  clipHost: remoteClipHost
};
