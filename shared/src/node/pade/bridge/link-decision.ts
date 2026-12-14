import { activeOf } from "@/shared/src/node/pade/records/records.ts";
import type { BridgeCandidate, DetectionFacts, PadeLink } from "@/shared/src/node/pade/types.ts";
import { PadeLinkKind } from "@/shared/src/node/pade/types.ts";

const HOUR_MS = 3_600_000;

/** PADE keeps a session's model-state file this long; past it nobody resumes the conversation. */
export const RECORD_RETENTION_MS = 14 * 24 * HOUR_MS;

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
  // A bridge may not name its conversation: the agent's latest one is then the session in front
  const conversation = file.conversationId ?? facts.conversationFromEnvironment;
  const session = newestBy({
    items: facts.records.filter(candidate =>
      conversation === undefined ? candidate.agent === file.agent : candidate.conversationId === conversation
    ),
    at: candidate => candidate.lastActive
  });
  return {
    ...activeOf(session),
    kind: PadeLinkKind.BRIDGE,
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
          kind: PadeLinkKind.RESUME,
          conversationId: record.conversationId,
          agent: record.agent,
          ...activeOf(record)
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
          kind: PadeLinkKind.RESUME,
          conversationId,
          agent,
          ...activeOf(facts.records.find(candidate => candidate.conversationId === conversationId))
        }
  ) satisfies PadeLink | undefined;
}

function newestRecord(facts: DetectionFacts) {
  const oldest = facts.now - RECORD_RETENTION_MS;
  const record = newestBy({
    items: facts.records.filter(candidate => candidate.lastActive > oldest),
    at: candidate => candidate.lastActive
  });
  return (
    record === undefined
      ? undefined
      : {
          kind: PadeLinkKind.RESUME,
          conversationId: record.conversationId,
          agent: record.agent,
          ...activeOf(record)
        }
  ) satisfies PadeLink | undefined;
}

/**
 * The one link to use. A live bridge PADE published for this project is enough on its own: PADE publishes only a
 * project it opened in an editor, and a JetBrains launcher hands that project to an IDE already running, which never
 * sees PADE's environment. Anything else (resuming a recorded conversation) needs PADE to have launched this editor.
 */
export function decideLink(facts: DetectionFacts) {
  const bridge = liveBridge(facts);
  if (bridge !== undefined) {
    return bridge;
  }

  const isLaunchedByPade = facts.launchEvidence.size > 0;
  if (!isLaunchedByPade) {
    return undefined;
  }

  return (environmentConversation(facts) ?? staleBridgeConversation(facts) ?? newestRecord(facts)) satisfies
    | PadeLink
    | undefined;
}
