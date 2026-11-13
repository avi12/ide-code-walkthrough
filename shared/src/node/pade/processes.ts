// Which processes are PADE's, read from a process table. Pure: the table comes from the operating system.
import { fileNameOf, isPadeExecutable } from "./paths.ts";

export interface ProcessEntry {
  readonly pid: number;
  readonly parentPid: number;
  readonly name: string;
}

export type ProcessTable = ReadonlyMap<number, ProcessEntry>;

const MAXIMUM_ANCESTORS = 16;
const PS_LINE = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/;
const CSV_LINE = /^"(\d+)","(\d+)","(.*)"$/;

const tableOf = (entries: readonly ProcessEntry[]): ProcessTable => new Map(entries.map(entry => [entry.pid, entry]));

const parseLines = (text: string, pattern: RegExp): ProcessTable =>
  tableOf(
    text.split(/\r?\n/).flatMap(row => {
      const match = pattern.exec(row);
      const [, pid, parentPid, name] = match ?? [];
      return pid === undefined || parentPid === undefined || name === undefined
        ? []
        : [
            {
              pid: Number(pid),
              parentPid: Number(parentPid),
              name
            }
          ];
    })
  );

/** `ps -A -o pid=,ppid=,comm=` output. */
export const parsePsTable = (text: string): ProcessTable => parseLines(text, PS_LINE);

/** PowerShell `Get-CimInstance Win32_Process | Select ProcessId,ParentProcessId,Name | ConvertTo-Csv` output. */
export const parseCsvTable = (text: string): ProcessTable => parseLines(text, CSV_LINE);

const isPade = (entry: ProcessEntry): boolean => isPadeExecutable(fileNameOf(entry.name));

export const isPadeRunning = (table: ProcessTable): boolean => [...table.values()].some(isPade);

/** Whether the PADE that wrote a discovery file still runs: a reused pid running anything else does not count. */
export const isPadeAlive = (table: ProcessTable, pid: number): boolean => {
  const entry = table.get(pid);
  return entry !== undefined && isPade(entry);
};

/** Whether a PADE executable is among `pid`'s live ancestors. */
export const hasPadeAncestor = (table: ProcessTable, pid: number): boolean => {
  const visited = new Set<number>([pid]);
  let current = table.get(pid)?.parentPid;
  for (let depth = 0; depth < MAXIMUM_ANCESTORS && current !== undefined && !visited.has(current); depth += 1) {
    visited.add(current);
    const entry = table.get(current);
    if (entry === undefined) {
      return false;
    }

    if (isPade(entry)) {
      return true;
    }

    current = entry.parentPid;
  }
  return false;
};
