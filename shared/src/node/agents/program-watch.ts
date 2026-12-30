// Says when to look for the agents' programs again: it asks every few seconds whether a folder the search looks in, or a
// file that lists agents, is another than before, so an agent that is installed or removed is noticed whichever installer
// did it. It never says what changed; the search does.
// The folders are asked, not watched by events: on Windows an open watch keeps every folder above it from being renamed,
// which the installer of any program may need, and a link that is switched (nvm's) leaves a watch on the old folder.
import { stat } from "node:fs/promises";
import path from "node:path";

import type { SearchEnvironment } from "./executable-locator.ts";
import { isPackageOf } from "./executable-locator.ts";
import { newestSearchEnvironment, subdirectories } from "./program-search.ts";

/** Asking some eighty folders this often takes about a five-hundredth of one processor core. */
const INTERVAL_MS = 5000;

/** How long a burst of writes (an installer writes several files) must be over before the agents are looked for. */
const SETTLE_MS = 500;

/** What a change of is worth a look, beside the folders of the search. */
export interface WantedPrograms {
  /** What the programs are called, without the extension of a file on Windows. */
  readonly programs: readonly string[];
  /** Absolute paths: the files that list agents, and the programs these start by their path. */
  readonly files: readonly string[];
}

/** Everything to ask, there or not: a folder that is missing now is what an installer may bring. */
function targetsOf({ wanted, environment }: { wanted: WantedPrograms; environment: SearchEnvironment }) {
  const packages = environment.packageRoots.flatMap(subdirectories).filter(folder =>
    wanted.programs.some(program =>
      isPackageOf({
        folderName: path.basename(folder),
        program
      })
    )
  );
  return [...new Set([...environment.directories, ...environment.packageRoots, ...packages, ...wanted.files])];
}

/** Which folder or file is there and when it last changed: a folder changes as something in it comes or goes. */
async function stampOf(target: string) {
  try {
    const { ino, mtimeNs } = await stat(target, { bigint: true });
    return `${ino} ${mtimeNs}`;
  } catch {
    return "";
  }
}

/**
 * Asks after the folders of the search and what else is wanted.
 *
 * @param options - `onTouched` runs when something changed and it is quiet again; `environment` names the folders.
 * @returns `arm`, which takes things as they are now for what later ones are compared with, and `stop`.
 * @example
 *   const watched = createProgramWatch({ onTouched: look });
 *   await watched.arm({ programs: ["claude"], files: [acpFile] });
 */
export function createProgramWatch({
  onTouched,
  environment = newestSearchEnvironment,
  intervalMs = INTERVAL_MS,
  settleMs = SETTLE_MS
}: {
  onTouched: () => void;
  environment?: () => Promise<SearchEnvironment>;
  intervalMs?: number;
  settleMs?: number;
}) {
  let timer: NodeJS.Timeout | undefined;
  /** Counts the times it was armed or stopped: a question asked before that says nothing any more. */
  let generation = 0;

  function follow({ targets, before }: { targets: readonly string[]; before: string }) {
    const asked = generation;
    let last = before;
    let isTouched = false;

    async function ask() {
      const current = await stampsOf(targets);
      if (asked !== generation) {
        return;
      }

      const isQuiet = current === last;
      last = current;

      if (isTouched && isQuiet) {
        isTouched = false;
        onTouched();
      } else if (!isQuiet) {
        isTouched = true;
      }

      schedule();
    }

    function schedule() {
      timer = setTimeout(
        () => {
          void ask();
        },
        isTouched ? settleMs : intervalMs
      );
      // It must not keep a program running that has nothing else to do
      timer.unref();
    }

    schedule();
  }

  function forget() {
    clearTimeout(timer);
    generation += 1;
    return generation;
  }

  return {
    async arm(wanted: WantedPrograms) {
      const armed = forget();
      const targets = targetsOf({
        wanted,
        environment: await environment()
      });
      const before = await stampsOf(targets);
      if (armed === generation) {
        follow({
          targets,
          before
        });
      }
    },
    stop() {
      forget();
    }
  };
}

async function stampsOf(targets: readonly string[]) {
  const stamps = await Promise.all(targets.map(stampOf));
  return stamps.join("\n");
}

/** What `createProgramWatch` returns. */
export type ProgramWatch = ReturnType<typeof createProgramWatch>;
