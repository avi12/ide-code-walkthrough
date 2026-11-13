import type { BridgeLink, PadeLink, PadeReplyOutcome, ResumeLink } from "@ide-code-walkthrough/shared/node";
import type { ReplyTarget } from "@ide-code-walkthrough/shared/protocol";

import { routingOf } from "./reply-routing.ts";
import type { ReplyRouting } from "./reply-routing.ts";

export const NO_SESSION_NOTE = "No PADE session found for this project; reply to the chat instead";

/** What a reply into PADE changes in the chat. */
export interface PadeReplySink {
  addUserTurn(text: string): void;
  addAgentNote(text: string): void;
  setBusy(progress: string | undefined): void;
  /** Resumes the PADE conversation headlessly with `prompt`; the answer lands in the chat like any other. */
  resume(prompt: string, link: ResumeLink): Promise<void>;
}

export interface PadeReplyPorts {
  detect(): Promise<PadeLink | undefined>;
  send(link: BridgeLink, text: string): Promise<PadeReplyOutcome>;
  isEnabled(): boolean;
  /** The link or the chosen target changed: pages need a fresh view. */
  onChange(): void;
}

export const outcomeNote = (outcome: PadeReplyOutcome): string => {
  switch (outcome.kind) {
    case "delivered":
      return "Sent to the PADE session; the answer continues there";
    case "sessionGone":
      return "The PADE session is gone; reply again to continue here";
    case "failed":
      return `Could not reach PADE: ${outcome.message}`;
  }
};

/** The PADE link, the Chat / PADE choice, and sending a reply into the session. */
export class PadeReplies {
  readonly #ports: PadeReplyPorts;
  #link: PadeLink | undefined;
  #chosen: ReplyTarget = "CHAT";

  constructor(ports: PadeReplyPorts) {
    this.#ports = ports;
  }

  routing(): ReplyRouting {
    return routingOf(this.#chosen, this.#link !== undefined, this.#ports.isEnabled());
  }

  setTarget(target: ReplyTarget): void {
    this.#chosen = target;
    this.#ports.onChange();
  }

  /** Looks again for the PADE session (it may open this project after the editor started). */
  async refresh(): Promise<PadeLink | undefined> {
    const link = await this.#ports.detect();
    const hasChanged = link?.kind !== this.#link?.kind || link?.agent !== this.#link?.agent;
    this.#link = link;

    if (hasChanged) {
      this.#ports.onChange();
    }

    return link;
  }

  /** Sends `prompt` (the follow-up prompt for `text`) to the PADE session, adding `text` to the chat as the user's turn. */
  async reply(text: string, prompt: string, sink: PadeReplySink): Promise<void> {
    sink.addUserTurn(text);
    const link = await this.refresh();
    if (link === undefined) {
      sink.addAgentNote(NO_SESSION_NOTE);
      return;
    }

    if (link.kind === "resume") {
      await sink.resume(prompt, link);
      return;
    }

    sink.setBusy("Sending to PADE");
    const outcome = await this.#ports.send(link, prompt);
    sink.setBusy(undefined);
    sink.addAgentNote(outcomeNote(outcome));
  }
}
