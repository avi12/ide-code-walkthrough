import path from "node:path";

import { OsPlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { appFolder } from "@/shared/src/node/files/app-folder.ts";
import { runTool, ToolFailure } from "@/shared/src/node/run-tool.ts";

import { createKeyFile, KEYRING_ENTRY, UNLOCK_TIMEOUT_MS } from "./keyring.ts";
import type { KeyFile, Keyring } from "./keyring.ts";
import { createLinuxKeyring } from "./linux-keyring.ts";

const SECURITY = "/usr/bin/security";
/** What `security` ends with when the keychain holds no such item. */
const NO_SUCH_ITEM = 44;

const PROTECT_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$bytes = [Text.Encoding]::UTF8.GetBytes([Console]::In.ReadToEnd())
$sealed = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')
[Console]::Out.Write([Convert]::ToBase64String($sealed))
`;

/** Prints nothing for what this user cannot open: another account's, or damaged. */
const UNPROTECT_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
try {
  $sealed = [Convert]::FromBase64String([Console]::In.ReadToEnd())
  $bytes = [Security.Cryptography.ProtectedData]::Unprotect($sealed, $null, 'CurrentUser')
  [Console]::Out.Write([Text.Encoding]::UTF8.GetString($bytes))
} catch [FormatException], [Security.Cryptography.CryptographicException] { exit 0 }
`;

function runPowerShell({ script, input }: { script: string; input: string }) {
  return runTool({
    command: "powershell",
    args: ["-NoProfile", "-NonInteractive", "-Command", script],
    input,
    timeoutMs: UNLOCK_TIMEOUT_MS
  });
}

/**
 * Windows has no place for it but seals it to the signed-in user (DPAPI), so a copy of `keyFile` is no use on another
 * account or machine. Run through PowerShell, on stdin and stdout, so that none of it reaches a command line.
 * https://learn.microsoft.com/dotnet/api/system.security.cryptography.protecteddata
 */
export function createWindowsKeyring(keyFile: KeyFile) {
  return {
    async find() {
      const sealed = await keyFile.find();
      if (sealed === undefined) {
        return undefined;
      }

      const secret = await runPowerShell({
        script: UNPROTECT_SCRIPT,
        input: sealed
      });
      return secret === "" ? undefined : secret;
    },
    store: async secret =>
      keyFile.store(
        await runPowerShell({
          script: PROTECT_SCRIPT,
          input: secret
        })
      )
  } satisfies Keyring;
}

/** The login keychain of macOS. Its tool takes a secret as an argument only, or as a line of commands on stdin. */
const macKeychain: Keyring = {
  async find() {
    try {
      return await runTool({
        command: SECURITY,
        args: ["find-generic-password", "-s", KEYRING_ENTRY.SERVICE, "-a", KEYRING_ENTRY.ACCOUNT, "-w"],
        timeoutMs: UNLOCK_TIMEOUT_MS
      });
    } catch (error) {
      const isNone = error instanceof ToolFailure && error.exitCode === NO_SUCH_ITEM;
      if (isNone) {
        return undefined;
      }

      throw error;
    }
  },
  async store(secret) {
    await runTool({
      command: SECURITY,
      args: ["-i"],
      input: `add-generic-password -U -s ${KEYRING_ENTRY.SERVICE} -a ${KEYRING_ENTRY.ACCOUNT} -w ${secret}\n`,
      timeoutMs: UNLOCK_TIMEOUT_MS
    });
  }
};

const keyFile = createKeyFile(path.join(appFolder(), "sign-in.key"));

/** Where each system keeps a user's secret, unlocked with their own sign-in to the computer. */
export const systemKeyrings: Readonly<Record<OsPlatform, Keyring>> = {
  [OsPlatform.WINDOWS]: createWindowsKeyring(keyFile),
  [OsPlatform.MACOS]: macKeychain,
  [OsPlatform.LINUX]: createLinuxKeyring({ keyFile })
};
