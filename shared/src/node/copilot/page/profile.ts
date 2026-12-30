import path from "node:path";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { browserFolder } from "@/shared/src/node/browser/browser.ts";
import { PROFILE_ARGS } from "@/shared/src/node/browser/sign-in-profile.ts";
import { createSharedTurns } from "@/shared/src/node/turns/shared-turns.ts";

/** Lets Edge sign the page in with the account Windows uses. */
const WINDOWS_SIGN_IN_ARG = "--enable-features=msSingleSignOnOSForPrimaryAccountIsShared";
const PROFILE_FOLDER = "copilot-browser";

/** The arguments that open a browser on the profile the Microsoft account is signed in to. */
export function copilotProfileArgs({ browser, home, platform }: { browser: string; home: string; platform: string }) {
  const folder = browserFolder({
    browser,
    home
  });
  return [
    `--user-data-dir=${path.join(folder, PROFILE_FOLDER)}`,
    ...PROFILE_ARGS,
    ...(platform === NodePlatform.WINDOWS ? [WINDOWS_SIGN_IN_ARG] : [])
  ];
}

/** Everything that opens a browser on that profile waits here, in every IDE: it takes only one at a time. */
export const inCopilotProfile = createSharedTurns(PROFILE_FOLDER);
