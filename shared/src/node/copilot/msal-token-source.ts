import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

import type { AccessTokenSource, TokenResult } from "./access.ts";
import { accessToken } from "./access.ts";
import { MSAL_TOKEN_SCRIPT } from "./msal-script.ts";

const AUTHORITY = "https://login.microsoftonline.com/consumers";
const POWERSHELL = "powershell.exe";
const POWERSHELL_FLAGS = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand"] as const;
/** Shared with PADE, so one setting points both at a dll. */
export const MSAL_RUNTIME_VARIABLE = "PADE_MSALRUNTIME";
const DEFAULT_TIMEOUT_MS = 30_000;

type Environment = Readonly<Record<string, string | undefined>>;

const WINDOWS_10_MAJOR = 10;

/** Windows 10 is NT 10.0 (Windows 11 too): the lowest release `msalruntime` and the sign-in broker run on. */
export function isWindows10OrLater({ platform, release }: { platform: string; release: string }) {
  const major = Number.parseInt(release.split(".")[0] ?? "", 10);
  return platform === "win32" && Number.isInteger(major) && major >= WINDOWS_10_MAJOR;
}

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

export function encodedPowerShell(script: string) {
  return Buffer.from(script, "utf16le").toString("base64");
}

/** What a finished helper run means: the token on stdout, else its stderr as the reason. */
export function tokenOfHelperRun({
  exitCode,
  stdout,
  stderr
}: {
  exitCode: number | null;
  stdout: string;
  stderr: string;
}) {
  const output = stdout.trim();
  if (exitCode === 0 && output !== "") {
    return {
      kind: "acquired",
      token: accessToken(output)
    } satisfies TokenResult;
  }

  const reason = stderr.trim();
  return {
    kind: "unavailable",
    reason: reason === "" ? "The MSAL helper printed no token" : reason
  } satisfies TokenResult;
}

export interface MsalTokenSourceOptions {
  readonly clientId: string;
  readonly scope: string;
  readonly timeoutMs?: number;
  readonly platform?: string;
  readonly environment?: Environment;
}

/**
 * A token from Microsoft's `msalruntime.dll` (Git for Windows ships it), acquired silently for the account Windows
 * is signed in to, through a PowerShell helper: Node has no MSAL broker binding of its own.
 */
export class MsalRuntimeTokenSource implements AccessTokenSource {
  private readonly timeoutMs: number;
  private readonly platform: string;
  private readonly environment: Environment;

  constructor(private readonly options: MsalTokenSourceOptions) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.platform = options.platform ?? process.platform;
    this.environment = options.environment ?? process.env;
  }

  acquire(signal: AbortSignal) {
    if (this.platform !== "win32") {
      return Promise.resolve<TokenResult>({
        kind: "unavailable",
        reason: "Signing in with MSAL needs Windows"
      });
    }

    const runtime = msalRuntimePath({ environment: this.environment });
    if (runtime === undefined) {
      return Promise.resolve<TokenResult>({
        kind: "unavailable",
        reason: "msalruntime.dll was not found (install Git for Windows)"
      });
    }

    return this.run({
      runtime,
      signal
    });
  }

  private run({ runtime, signal }: { runtime: string; signal: AbortSignal }) {
    return new Promise<TokenResult>(resolve => {
      const child = spawn(POWERSHELL, [...POWERSHELL_FLAGS, encodedPowerShell(MSAL_TOKEN_SCRIPT)], {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        env: {
          ...this.environment,
          WALKTHROUGH_MSALRUNTIME: runtime,
          WALKTHROUGH_MSAL_CLIENT_ID: this.options.clientId,
          WALKTHROUGH_MSAL_AUTHORITY: AUTHORITY,
          WALKTHROUGH_MSAL_SCOPE: this.options.scope
        }
      });
      let stdout = "";
      let stderr = "";
      let isSettled = false;
      function settle(result: TokenResult) {
        if (isSettled) {
          return;
        }

        isSettled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        child.kill();
        resolve(result);
      }
      function onAbort() {
        return settle({
          kind: "unavailable",
          reason: "The sign-in was cancelled"
        });
      }
      const timer = setTimeout(
        () =>
          settle({
            kind: "unavailable",
            reason: `The MSAL helper took longer than ${this.timeoutMs / 1000} s`
          }),
        this.timeoutMs
      );
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => (stdout += chunk));
      child.stderr.on("data", (chunk: string) => (stderr += chunk));
      child.on("error", error =>
        settle({
          kind: "unavailable",
          reason: `PowerShell could not run the MSAL helper: ${error.message}`
        })
      );
      child.on("close", code =>
        settle(
          tokenOfHelperRun({
            exitCode: code,
            stdout,
            stderr
          })
        )
      );

      if (signal.aborted) {
        onAbort();
        return;
      }

      signal.addEventListener("abort", onAbort);
    });
  }
}
