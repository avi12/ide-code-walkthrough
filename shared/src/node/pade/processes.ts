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

function tableOf(entries: readonly ProcessEntry[]) {
  return new Map(entries.map(entry => [entry.pid, entry]));
}

function parseLines({ text, pattern }: { text: string; pattern: RegExp }) {
  return tableOf(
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
}

/** `ps -A -o pid=,ppid=,comm=` output. */
export function parsePsTable(text: string) {
  return parseLines({
    text,
    pattern: PS_LINE
  });
}

/** PowerShell `Get-CimInstance Win32_Process | Select ProcessId,ParentProcessId,Name | ConvertTo-Csv` output. */
export function parseCsvTable(text: string) {
  return parseLines({
    text,
    pattern: CSV_LINE
  });
}

function isPade(entry: ProcessEntry) {
  return isPadeExecutable(fileNameOf(entry.name));
}

export function isPadeRunning(table: ProcessTable) {
  return [...table.values()].some(isPade);
}

/** Whether the PADE that wrote a discovery file still runs: a reused pid running anything else does not count. */
export function isPadeAlive({ table, pid }: { table: ProcessTable; pid: number }) {
  const entry = table.get(pid);
  return entry !== undefined && isPade(entry);
}

/** Whether a PADE executable is among `pid`'s live ancestors. */
export function hasPadeAncestor({ table, pid }: { table: ProcessTable; pid: number }) {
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
}
