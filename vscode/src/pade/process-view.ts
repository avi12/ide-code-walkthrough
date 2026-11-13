import { execFile } from "node:child_process";

import {
  hasPadeAncestor,
  isPadeAlive,
  isPadeRunning,
  parseCsvTable,
  parsePsTable
} from "@ide-code-walkthrough/shared/node";
import type { PadeProcessView, ProcessTable } from "@ide-code-walkthrough/shared/node";

const LIST_TIMEOUT_MS = 10_000;
const LIST_BUFFER_BYTES = 16 * 1024 * 1024;
const WINDOWS_LIST =
  "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Csv -NoTypeInformation";

function run({ command, args }: { command: string; args: readonly string[] }) {
  return new Promise<string | undefined>(resolve => {
    execFile(
      command,
      [...args],
      {
        timeout: LIST_TIMEOUT_MS,
        maxBuffer: LIST_BUFFER_BYTES,
        windowsHide: true
      },
      (error, stdout) => {
        resolve(error === null ? stdout : undefined);
      }
    );
  });
}

/** The running processes with their parents; empty when the operating system will not list them. */
export async function readProcessTable(isWindows: boolean) {
  if (isWindows) {
    const text = await run({
      command: "powershell.exe",
      args: ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_LIST]
    });
    return parseCsvTable(text ?? "");
  }

  return parsePsTable(
    (await run({
      command: "ps",
      args: ["-A", "-ww", "-o", "pid=,ppid=,comm="]
    })) ?? ""
  );
}

/** A snapshot of the process table, read once per detection, answering for the editor's own process. */
export function processViewOf({ table, ownPid }: { table: ProcessTable; ownPid: number }) {
  return {
    isPadeRunning: () => isPadeRunning(table),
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
