import { unwatchFile, watchFile } from "node:fs";
import type { Stats } from "node:fs";

const CHECK_INTERVAL_MS = 2_000;

/**
 * Calls `onChange` whenever PADE writes or removes a discovery file: both move the folder's modification time. The
 * folder's time is polled, one `stat` per interval, since the folder may not exist yet.
 */
export function watchBridgeFolder({
  path,
  onChange,
  interval = CHECK_INTERVAL_MS
}: {
  path: string;
  onChange: () => void;
  interval?: number;
}) {
  function check(...[current, previous]: [current: Stats, previous: Stats]) {
    if (current.mtimeMs !== previous.mtimeMs) {
      onChange();
    }
  }

  watchFile(
    path,
    {
      interval,
      persistent: false
    },
    check
  );
  return () => {
    unwatchFile(path, check);
  };
}
