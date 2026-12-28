import { IS_WINDOWS } from "@/shared/src/host/os-audio/system/platform.ts";
import { createPadeChangeLink } from "@/shared/src/host/pade/pade-changes.ts";

import { sendToBridge } from "./bridge-client.ts";
import { watchBridgeFolder } from "./bridge-watch.ts";
import { detectPadeLink, padeBridgeDirectory } from "./pade-detection.ts";

/** Looks for the PADE session the IDE was opened from; change requests go there. */
export function createPadeChanges({
  root,
  isEnabled,
  onChange
}: {
  root: string | undefined;
  isEnabled: () => boolean;
  onChange: () => void;
}) {
  return createPadeChangeLink({
    detect: () => (root === undefined ? Promise.resolve(undefined) : detectPadeLink(root)),
    send: (link, text) =>
      sendToBridge({
        link,
        text,
        isWindows: IS_WINDOWS
      }),
    watch(onBridgeChange) {
      const path = padeBridgeDirectory();
      return path === undefined
        ? () => {}
        : watchBridgeFolder({
            path,
            onChange: onBridgeChange
          });
    },
    isEnabled,
    onChange
  });
}
