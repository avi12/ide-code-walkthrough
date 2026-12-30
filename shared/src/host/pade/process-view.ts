import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { hasPadeAncestor, isPadeAlive, parseCsvTable, parsePsTable } from "@/shared/src/node/index.ts";
import type { PadeProcessView, ProcessTable } from "@/shared/src/node/index.ts";

const LIST_TIMEOUT_MS = 10_000;
const LIST_BUFFER_BYTES = 16 * 1024 * 1024;
const WINDOWS_LIST =
  "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Csv -NoTypeInformation";

/** What a command printed, or nothing when it failed. */
async function run([command, ...args]: readonly [string, ...string[]]) {
  try {
    const { stdout } = await promisify(execFile)(command, args, {
      timeout: LIST_TIMEOUT_MS,
      maxBuffer: LIST_BUFFER_BYTES,
      windowsHide: true
    });
    return stdout;
  } catch {
    return "";
  }
}

/** The running processes with their parents; empty when the operating system will not list them. */
export async function readProcessTable(isWindows: boolean) {
  return isWindows
    ? parseCsvTable(await run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", WINDOWS_LIST]))
    : parsePsTable(await run(["ps", "-A", "-ww", "-o", "pid=,ppid=,comm="]));
}

/** A snapshot of the process table, read once per detection, answering for the editor's own process. */
export function processViewOf({ table, ownPid }: { table: ProcessTable; ownPid: number }) {
  return {
    isPadeAlive: pid =>
      isPadeAlive({
        table,
        pid
      }),
    hasPadeAncestor: () =>
      hasPadeAncestor({
        table,
        pid: ownPid
      })
  } satisfies PadeProcessView;
}
