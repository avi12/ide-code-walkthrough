import { translate } from "@/shared/src/i18n/index.ts";
import type { WalkthroughStep } from "@/shared/src/index.ts";
import { changeRequestPrompt } from "@/shared/src/index.ts";
import { Role } from "@/shared/src/model.ts";
import type { BridgeLink, PadeLink, PadeReplyOutcome } from "@/shared/src/node/index.ts";
import { PadeLinkKind, PadeReplyOutcomeKind } from "@/shared/src/node/pade/types.ts";
import { PadeStatus } from "@/shared/src/protocol/index.ts";

interface PadeChangePorts {
  detect(): Promise<PadeLink | undefined>;
  send(link: BridgeLink, text: string): Promise<PadeReplyOutcome>;
  /** Reports each time PADE offers or withdraws a session; returns how to stop. */
  watch(onBridgeChange: () => void): () => void;
  isEnabled(): boolean;
  /** The link changed: pages need a fresh view. */
  onChange(): void;
}

function outcomeNote(outcome: PadeReplyOutcome) {
  switch (outcome.kind) {
    case PadeReplyOutcomeKind.DELIVERED:
      return translate("pade_sent");
    case PadeReplyOutcomeKind.SESSION_GONE:
      return translate("pade_closed");
    case PadeReplyOutcomeKind.FAILED:
      return translate("pade_unreachable", outcome.message);
  }
}

/** The PADE link: whose model the session uses, and sending it a change to make. */
export function createPadeChangeLink(ports: PadeChangePorts) {
  let current: PadeLink | undefined;
  /** Set once the user picks an agent, model or effort here, which then wins over the session's. */
  let isOwnChoice = false;
  /** The latest look for the session: an earlier one that finishes late is out of date. */
  let latestLookup = 0;

  /** Looks again for the PADE session (it may open this project after the editor started). */
  async function refresh() {
    latestLookup += 1;
    const lookup = latestLookup;
    const link = await ports.detect();
    if (lookup !== latestLookup) {
      return link;
    }

    const hasChanged =
      link?.kind !== current?.kind ||
      link?.agent !== current?.agent ||
      link?.active?.model !== current?.active?.model ||
      link?.active?.effort !== current?.active?.effort;
    current = link;

    if (hasChanged) {
      ports.onChange();
    }

    return link;
  }

  /** What the chat says about PADE; null without a session, or with requests switched off. */
  function status() {
    const link = ports.isEnabled() ? current : undefined;
    if (link === undefined) {
      return null;
    }

    return link.kind === PadeLinkKind.BRIDGE ? PadeStatus.CONNECTED : PadeStatus.FOUND;
  }

  // PADE may quit, relaunch or move to another session while the editor stays open
  const stopWatching = ports.watch(() => {
    void refresh();
  });

  return {
    dispose: stopWatching,
    status,
    /** The PADE session's agent, model and effort, until the user picks their own. */
    inherited() {
      const link = current;
      return !isOwnChoice && link?.agent !== undefined
        ? {
            agent: link.agent,
            model: link.active?.model,
            effort: link.active?.effort
          }
        : undefined;
    },
    useOwnChoice() {
      isOwnChoice = true;
    },
    /** What is known of the session, for the next version of the code to start from. */
    known: () => ({
      link: current,
      isOwnChoice
    }),
    /** Starts from what an earlier version of the code knew, until the first look. */
    adopt(known: { readonly link: PadeLink | undefined; readonly isOwnChoice: boolean }) {
      current = known.link;
      ({ isOwnChoice } = known);
    },
    refresh,
    /** Asks the running session to change `step` as `text` says; `record` writes what happened under the step. */
    async request({
      text,
      step,
      record
    }: {
      text: string;
      step: WalkthroughStep;
      record: (message: { role: Role; text: string }) => void;
    }) {
      const trimmed = text.trim();
      const isIgnored = trimmed === "" || !ports.isEnabled();
      if (isIgnored) {
        return;
      }

      record({
        role: Role.USER,
        text: translate("change_request", trimmed)
      });
      const link = await refresh();
      if (link?.kind !== PadeLinkKind.BRIDGE) {
        record({
          role: Role.AGENT,
          text: translate(link === undefined ? "pade_no_session" : "pade_closed")
        });
        return;
      }

      const outcome = await ports.send(
        link,
        changeRequestPrompt({
          text: trimmed,
          step
        })
      );
      record({
        role: Role.AGENT,
        text: outcomeNote(outcome)
      });
    }
  };
}

/** The PADE link: what `createPadeChangeLink` returns. */
export type PadeChanges = ReturnType<typeof createPadeChangeLink>;
