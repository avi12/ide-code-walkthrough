import { translate } from "@/shared/src/i18n/index.ts";
import { runTool, ToolFailure } from "@/shared/src/node/run-tool.ts";
import { isNotFound } from "@/shared/src/system-error.ts";

import { KEYRING_ENTRY, UNLOCK_TIMEOUT_MS } from "./keyring.ts";
import type { KeyFile, Keyring } from "./keyring.ts";

const SECRET_TOOL = "secret-tool";
const ATTRIBUTES = ["service", KEYRING_ENTRY.SERVICE, "account", KEYRING_ENTRY.ACCOUNT] as const;
/** What the tool says, in English, where nothing keeps secrets, or there is no desktop session to ask. */
const NO_KEYRING =
  /was not provided by any \.service files|cannot autolaunch d-bus|address is empty|could not connect/iu;

function isNoKeyring(error: unknown) {
  return error instanceof ToolFailure && (isNotFound(error.cause) || NO_KEYRING.test(error.message));
}

/**
 * The keyring of a Linux desktop (GNOME's, KDE's and others), by the tool of libsecret. Not every desktop has them: the
 * secret then goes into `keyFile`. That is only for a keyring that is not there, never for one that is locked.
 */
export function createLinuxKeyring({ keyFile, run = runTool }: { keyFile: KeyFile; run?: typeof runTool }) {
  function secretTool({ args, input = "" }: { args: readonly string[]; input?: string }) {
    return run({
      command: SECRET_TOOL,
      args,
      input,
      environment: {
        LC_ALL: "C"
      },
      timeoutMs: UNLOCK_TIMEOUT_MS
    });
  }

  /** What the keyring lists of ours, which asks nobody to unlock it; undefined where there is no keyring. */
  async function listed() {
    try {
      return await secretTool({ args: ["search", ...ATTRIBUTES] });
    } catch (error) {
      if (isNoKeyring(error)) {
        return undefined;
      }

      throw error;
    }
  }

  return {
    /** The file comes first: it is only there since the keyring once was not, and what is sealed is sealed with it. */
    async find() {
      const secret = await keyFile.find();
      if (secret !== undefined) {
        return secret;
      }

      const entries = (await listed()) ?? "";
      return entries.trim() === "" ? undefined : secretTool({ args: ["lookup", ...ATTRIBUTES] });
    },
    async store(secret) {
      if ((await listed()) === undefined) {
        await keyFile.store(secret);
        return;
      }

      await secretTool({
        args: ["store", `--label=${translate("manifest_display_name")}`, ...ATTRIBUTES],
        input: secret
      });
      await keyFile.forget();
    }
  } satisfies Keyring;
}
