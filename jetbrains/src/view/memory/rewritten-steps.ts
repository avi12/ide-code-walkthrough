import { Role } from "@ide-code-walkthrough/shared";
import { splitStreaming } from "@ide-code-walkthrough/shared/page/text.ts";
import type { ChatView, TurnView } from "@ide-code-walkthrough/shared/protocol";

/**
 * The stale steps the agent is rewriting now, whose progress belongs where they are.
 *
 * @param view - What the chat shows.
 * @returns Where the rewrite starts, or undefined while the agent is doing anything else.
 * @example
 *   rewrittenSteps(view)?.step;
 */
export function rewrittenSteps({
  isBusy,
  staleFrom,
  turns
}: Pick<ChatView, "isBusy" | "staleFrom"> & { readonly turns: readonly Pick<TurnView, "role">[] }) {
  // A question adds a turn of the user's own, and its answer is written at the chat's end
  const isRewriting = isBusy && turns.at(-1)?.role !== Role.USER;
  return isRewriting ? staleFrom : undefined;
}

/**
 * How much of a rewrite the answer has written, out of as many steps as are being rewritten.
 *
 * @param view - What the chat shows.
 * @returns A share below 1, since the last step is still being written when it appears, or undefined while the length of
 *   the work is unknown.
 * @example
 *   rewrittenShare(view); // 0.5
 */
export function rewrittenShare(
  view: Omit<Parameters<typeof rewrittenSteps>[0], "turns"> &
    Pick<ChatView, "streamingText"> & {
      readonly turns: readonly (Pick<TurnView, "role" | "id"> & {
        readonly walkthrough?: { readonly steps: readonly unknown[] } | null | undefined;
      })[];
    }
) {
  const rewritten = rewrittenSteps(view);
  const { stepsSoFar } = splitStreaming(view.streamingText);
  const total = view.turns.find(turn => turn.id === rewritten?.turn)?.walkthrough?.steps.length;
  if (rewritten === undefined || total === undefined || !stepsSoFar) {
    return undefined;
  }

  const count = total - rewritten.step;
  return Math.min(stepsSoFar, count) / (count + 1);
}
