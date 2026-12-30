import { readFile, rm } from "node:fs/promises";
import path from "node:path";

/** Below it are the control characters. */
const FIRST_PRINTABLE = 0x20;

/** A profile's history, which can be read while its browser runs; its cookies cannot. */
function historyFile(profile: string) {
  return path.join(profile, "Default", "History");
}

/** Forgets the pages a profile has been on, so that the ones found later are new. Only while no browser runs on it. */
export async function forgetVisits(profile: string) {
  const file = historyFile(profile);
  await Promise.all(
    [file, `${file}-journal`].map(name =>
      rm(name, {
        force: true
      })
    )
  );
}

/**
 * Whether an address of the history starts with `url`. The file is a database whose records put a control character
 * before an address, so one that only stands inside another address (`?continue=https://…`) does not count.
 */
export function hasAddress({ history, url }: { history: Buffer; url: string }) {
  let i = history.indexOf(url);
  while (i !== -1) {
    const before = history[i - 1];
    if (before !== undefined && before < FIRST_PRINTABLE) {
      return true;
    }

    i = history.indexOf(url, i + 1);
  }
  return false;
}

/** Whether the profile has been on a page that starts with `url`. The browser writes its history every ten seconds. */
export async function hasVisited({ profile, url }: { profile: string; url: string }) {
  try {
    return hasAddress({
      history: await readFile(historyFile(profile)),
      url
    });
  } catch {
    // Not written yet, or just being written: asked again soon
    return false;
  }
}
