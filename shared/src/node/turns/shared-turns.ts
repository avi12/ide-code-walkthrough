import path from "node:path";

import { appFolder } from "@/shared/src/node/files/app-folder.ts";

import { withFileLock } from "./file-lock.ts";
import { createTurns } from "./turns.ts";

/**
 * Turns as `createTurns` gives them, for what every IDE of this user shares under `name`: a browser's profile, say. They
 * hold between the IDEs too, and `signal` ends the wait for another one's turn.
 */
export function createSharedTurns(name: string) {
  const inTurn = createTurns();
  return <Result>({ run, signal }: { run: () => Promise<Result>; signal?: AbortSignal | undefined }) =>
    inTurn(() =>
      withFileLock({
        file: path.join(appFolder(), `${name}.lock`),
        run,
        signal
      })
    );
}

export type SharedTurns = ReturnType<typeof createSharedTurns>;
