import type { BridgeCandidate, DetectionFacts, PadeLink } from "./types.ts";

const HOUR_MS = 3_600_000;

/** PADE keeps a session's model-state file this long; past it nobody resumes the conversation. */
export const RECORD_RETENTION_MS = 14 * 24 * HOUR_MS;

/** With no sign PADE launched this editor, only a conversation PADE ran this recently counts as "the" session. */
export const RECENT_ACTIVITY_MS = 8 * HOUR_MS;

function newestBy<T>({ items, at }: { items: readonly T[]; at: (item: T) => number }) {
  let best: T | undefined;
  for (const item of items) {
    const isNewest = best === undefined || at(item) > at(best);
    if (isNewest) {
      best = item;
    }
  }
  return best;
}

function liveBridge(facts: DetectionFacts) {
  const live = newestBy({
    items: facts.bridges.filter(candidate => candidate.isWriterAlive),
    at: candidate => candidate.file.updatedAt
  });
  if (live === undefined) {
    return undefined;
  }

  const { file } = live;
  return {
    kind: "bridge",
    endpoint: file.endpoint,
    token: file.token,
    padeSessionId: file.session,
    agent: file.agent
  } satisfies PadeLink | undefined;
}

function environmentConversation(facts: DetectionFacts) {
  const id = facts.conversationFromEnvironment;
  const record = id === undefined ? undefined : facts.records.find(candidate => candidate.conversationId === id);
  return (
    record === undefined
      ? undefined
      : {
          kind: "resume",
          conversationId: record.conversationId,
          agent: record.agent
        }
  ) satisfies PadeLink | undefined;
}

function staleBridgeConversation(facts: DetectionFacts) {
  const oldest = facts.now - RECORD_RETENTION_MS;
  function isStaleAndRecent(candidate: BridgeCandidate) {
    return !candidate.isWriterAlive && candidate.file.updatedAt > oldest;
  }
  const stale = newestBy({
    items: facts.bridges.filter(isStaleAndRecent),
    at: candidate => candidate.file.updatedAt
  });
  const conversationId = stale?.file.conversationId;
  const agent = stale?.file.agent;
  return (
    conversationId === undefined || agent === undefined
      ? undefined
      : {
          kind: "resume",
          conversationId,
          agent
        }
  ) satisfies PadeLink | undefined;
}

function newestRecord(facts: DetectionFacts) {
  const isLaunchedByPade = facts.launchEvidence.size > 0;
  if (!isLaunchedByPade && !facts.isPadeRunning) {
    return undefined;
  }

  const oldest = facts.now - (isLaunchedByPade ? RECORD_RETENTION_MS : RECENT_ACTIVITY_MS);
  const record = newestBy({
    items: facts.records.filter(candidate => candidate.lastActive > oldest),
    at: candidate => candidate.lastActive
  });
  return (
    record === undefined
      ? undefined
      : {
          kind: "resume",
          conversationId: record.conversationId,
          agent: record.agent
        }
  ) satisfies PadeLink | undefined;
}

/** The one link to use, or undefined when nothing credibly ties this project to PADE. */
export function decideLink(facts: DetectionFacts) {
  return (liveBridge(facts) ??
    environmentConversation(facts) ??
    staleBridgeConversation(facts) ??
    newestRecord(facts)) satisfies PadeLink | undefined;
}
