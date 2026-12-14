// What detection reads the machine through, so that it is tested with fakes.
import type { EpochMillis } from "@/shared/src/node/pade/types.ts";

/** Bounded, failure-tolerant reads of the small files PADE and the agents leave: an unreadable file is just absent. */
export interface PadeFileSystem {
  jsonFiles(directory: string): Promise<readonly string[]>;
  readSmall(file: string): Promise<string | undefined>;
  firstLine(file: string): Promise<string | undefined>;
  modifiedAt(file: string): Promise<EpochMillis>;
  join(...parts: readonly string[]): string;
}

export interface PadeProcessView {
  isPadeAlive(pid: number): boolean;
  hasPadeAncestor(): boolean;
}

export interface DetectionEnvironment {
  readonly variables: Readonly<Record<string, string | undefined>>;
  readonly home: string;
  readonly isWindows: boolean;
  readonly now: () => EpochMillis;
}

export interface DetectionPorts {
  readonly files: PadeFileSystem;
  readonly processes: PadeProcessView;
  readonly environment: DetectionEnvironment;
}
