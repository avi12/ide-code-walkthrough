import { existsSync } from "node:fs";
import path from "node:path";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";

import type { AccessTokenSource, TokenResult } from "./access.ts";
import { accessToken } from "./access.ts";
import { TokenResultKind } from "./access.ts";
import { loadTokenAddon } from "./msal-addon.ts";
import type { TokenAddon } from "./msal-addon.ts";

const AUTHORITY = "https://login.microsoftonline.com/consumers";
/** Shared with PADE, so one setting points both at a dll. */
export const MSAL_RUNTIME_VARIABLE = "PADE_MSALRUNTIME";
const DEFAULT_TIMEOUT_MS = 30_000;

type Environment = Readonly<Record<string, string | undefined>>;

/** The dll `PADE_MSALRUNTIME` names, else the copy in Git for Windows (the first that exists). */
export function msalRuntimePath({
  environment,
  exists = existsSync
}: {
  environment: Environment;
  exists?: (file: string) => boolean;
}) {
  const named = environment[MSAL_RUNTIME_VARIABLE];
  if (named !== undefined && named !== "") {
    return named;
  }

  const programs =
    environment["LOCALAPPDATA"] === undefined ? [] : [path.win32.join(environment["LOCALAPPDATA"], "Programs")];
  const roots = [environment["ProgramFiles"], environment["ProgramFiles(x86)"], ...programs].flatMap(root =>
    root === undefined || root === "" ? [] : [root]
  );
  return roots.map(root => path.win32.join(root, "Git", "mingw64", "bin", "msalruntime.dll")).find(exists);
}

export interface MsalTokenSourceOptions {
  readonly clientId: string;
  readonly scope: string;
  /** The shipped `msal-token.node`; undefined where a host ships none. */
  readonly addonFile: string | undefined;
  readonly timeoutMs?: number;
  readonly platform?: string;
  readonly environment?: Environment;
  readonly load?: (file: string) => TokenAddon;
}

function unavailable(reason: string) {
  return {
    kind: TokenResultKind.UNAVAILABLE,
    reason
  } satisfies TokenResult;
}

/**
 * A token from Microsoft's `msalruntime.dll` (Git for Windows ships it), acquired silently for the account Windows
 * is signed in to, through the `msal-token` Rust addon.
 */
export function createMsalRuntimeTokenSource(options: MsalTokenSourceOptions) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const platform = options.platform ?? process.platform;
  const environment = options.environment ?? process.env;

  async function signIn({ runtimePath, signal }: { runtimePath: string; signal: AbortSignal }) {
    const { addonFile, clientId, scope, load = loadTokenAddon } = options;
    if (addonFile === undefined) {
      return unavailable("This installation ships no sign-in addon");
    }

    if (signal.aborted) {
      return unavailable("The sign-in was cancelled");
    }

    let stop: ((result: TokenResult) => void) | undefined;
    const stopped = new Promise<TokenResult>(resolve => {
      stop = resolve;
    });
    function onAbort() {
      stop?.(unavailable("The sign-in was cancelled"));
    }

    signal.addEventListener("abort", onAbort);
    const timer = setTimeout(
      () => stop?.(unavailable(`The sign-in took longer than ${timeoutMs / 1000} s`)),
      timeoutMs
    );
    try {
      const acquired = load(addonFile)
        .acquireToken({
          runtimePath,
          clientId,
          authority: AUTHORITY,
          scope
        })
        .then(
          token =>
            ({
              kind: TokenResultKind.ACQUIRED,
              token: accessToken(token)
            }) satisfies TokenResult
        );
      return await Promise.race([acquired, stopped]);
    } catch (error) {
      return unavailable(error instanceof Error ? error.message : "The sign-in failed");
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    }
  }

  return {
    acquire(signal: AbortSignal) {
      if (platform !== NodePlatform.WINDOWS) {
        return Promise.resolve<TokenResult>(unavailable("Signing in with MSAL needs Windows"));
      }

      const runtimePath = msalRuntimePath({ environment });
      if (runtimePath === undefined) {
        return Promise.resolve<TokenResult>(unavailable("msalruntime.dll was not found (install Git for Windows)"));
      }

      return signIn({
        runtimePath,
        signal
      });
    }
  } satisfies AccessTokenSource;
}
