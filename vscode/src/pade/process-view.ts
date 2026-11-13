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

const run = (command: string, args: readonly string[]): Promise<string | undefined> =>
  new Promise(resolve => {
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

/** The running processes with their parents; empty when the operating system will not list them. */
export const readProcessTable = async (isWindows: boolean): Promise<ProcessTable> => {
  if (isWindows) {
    const text = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_LIST]);
    return parseCsvTable(text ?? "");
  }

  return parsePsTable((await run("ps", ["-A", "-ww", "-o", "pid=,ppid=,comm="])) ?? "");
};

/** A snapshot of the process table, read once per detection, answering for the editor's own process. */
export const processViewOf = (table: ProcessTable, ownPid: number): PadeProcessView => ({
  isPadeRunning: () => isPadeRunning(table),
  isPadeAlive: pid => isPadeAlive(table, pid),
  hasPadeAncestor: () => hasPadeAncestor(table, ownPid)
});
