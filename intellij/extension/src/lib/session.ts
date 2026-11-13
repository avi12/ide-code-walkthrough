import { storage } from "#imports";

import { isLiveTab, parseSession, type Session } from "./session-schema.ts";

const sessionItem = storage.defineItem<unknown>("local:session", { fallback: null });

export async function loadSession() {
  return parseSession(await sessionItem.getValue());
}

/** The session, when `tab` is its Gemini tab. */
export async function loadTabSession(tab: { id?: number } | undefined) {
  const session = await loadSession();
  return isLiveTab({
    session,
    tabId: tab?.id
  })
    ? session
    : null;
}

let writes: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>) {
  const run = writes.then(task);
  writes = run.catch(() => {});
  return run;
}

export function saveSession(session: Session) {
  return enqueue(() => sessionItem.setValue(session));
}

export function clearSession() {
  return enqueue(() => sessionItem.removeValue());
}

export function updateSession(patch: Partial<Session>) {
  return enqueue(async () => {
    const session = await loadSession();
    if (!session) {
      return null;
    }

    const next = {
      ...session,
      ...patch
    };
    await sessionItem.setValue(next);
    return next;
  });
}
