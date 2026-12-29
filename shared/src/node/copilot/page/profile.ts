import path from "node:path";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { createTurns } from "@/shared/src/node/turns.ts";

import { PROFILE_ARGS } from "./tab.ts";

/** Lets Edge sign the page in with the account Windows uses. */
const WINDOWS_SIGN_IN_ARG = "--enable-features=msSingleSignOnOSForPrimaryAccountIsShared";

/** The arguments that open a browser on the profile the Microsoft account is signed in to. */
export function copilotProfileArgs({ home, platform }: { home: string; platform: string }) {
  return [
    `--user-data-dir=${path.join(home, ".ide-code-walkthrough", "copilot-browser")}`,
    ...PROFILE_ARGS,
    ...(platform === NodePlatform.WINDOWS ? [WINDOWS_SIGN_IN_ARG] : [])
  ];
}

/** Everything that opens a browser on that profile waits here: it takes only one at a time. */
export const inCopilotProfile = createTurns();
