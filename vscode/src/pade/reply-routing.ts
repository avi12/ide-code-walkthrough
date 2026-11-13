import type { ReplyTarget } from "@ide-code-walkthrough/shared/protocol";

/** The user's Chat / PADE choice, and whether replying to PADE is possible right now. */
export interface ReplyRouting {
  readonly chosen: ReplyTarget;
  readonly canReplyToPade: boolean;
  /** PADE only when it is chosen and reachable; otherwise the extension's own chat. */
  readonly effective: ReplyTarget;
}

export const NO_PADE_ROUTING: ReplyRouting = {
  chosen: "CHAT",
  canReplyToPade: false,
  effective: "CHAT"
};

export function routingOf({
  chosen,
  hasLink,
  isPadeReplyEnabled
}: {
  chosen: ReplyTarget;
  hasLink: boolean;
  isPadeReplyEnabled: boolean;
}) {
  const canReplyToPade = hasLink && isPadeReplyEnabled;
  return {
    chosen,
    canReplyToPade,
    effective: canReplyToPade ? chosen : "CHAT"
  } satisfies ReplyRouting;
}
