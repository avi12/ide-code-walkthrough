// On macOS a browser goes on without a window, so its exit does not tell that the listener closed it, and the system lists
// a closed window just as a minimized one. The process a browser runs for each page tells them apart: a minimized page
// keeps its own, and with the last window every one of them ends.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

/** Ends with the browser, and ends it: also for an IDE that is gone by then, or the browser would hold its profile on. */
const WATCH_SCRIPT = `
browser=$1
has_page() { /usr/bin/pgrep -q -P "$browser" -f -- --type=renderer; }
until has_page; do kill -0 "$browser" || exit 1; sleep 1; done
while has_page; do sleep 1; done
kill -TERM "$browser"
`;

/** Resolves once the browser has shown a page and closed all it showed. Rejects when that cannot be watched. */
export async function macPagesClosed({ processId, signal }: { processId: number; signal: AbortSignal }) {
  await promisify(execFile)("/bin/sh", ["-c", WATCH_SCRIPT, "sh", String(processId)], { signal });
}
