import type { AgentChoice, ChatId, Effort, ModelId, TurnId } from "@ide-code-walkthrough/shared";
import { effortById } from "@ide-code-walkthrough/shared";
import type { ReplyTarget, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";

import { agentChoiceById } from "@/vscode/src/settings/settings-model.ts";

/** What a page can make the host do; `routeMessage` maps every message to exactly one of these. */
export interface HostActions {
  ready(): void;
  ask(text: string): void;
  stepReply(text: string): void;
  goTo({ turn, stepIndex }: { turn: TurnId; stepIndex: number }): void;
  setTarget(target: ReplyTarget): void;
  setModel({ choice, model }: { choice: AgentChoice; model: ModelId | undefined }): void;
  setEffort(effort: Effort | undefined): void;
  openRecent(id: ChatId): void;
  deleteRecent(id: ChatId): void;
  clearRecents(): void;
  narrationFocus(sentence: number): void;
  openLink(url: URL): void;
  next(): void;
  previous(): void;
  cancel(): void;
  reset(): void;
  mic(): void;
  narrate(): void;
}

const ALLOWED_LINK_PROTOCOLS: readonly string[] = ["http:", "https:"];

/** The address a page asked to open, only when it is a plain web link. */
export function safeLink(text: string) {
  const url = URL.canParse(text) ? new URL(text) : undefined;
  const isAllowedLink = url !== undefined && ALLOWED_LINK_PROTOCOLS.includes(url.protocol);
  return (isAllowedLink ? url : undefined) satisfies URL | undefined;
}

export function routeMessage({ message, actions }: { message: WebviewMessage; actions: HostActions }) {
  switch (message.type) {
    case "ready":
      actions.ready();
      return;
    case "ask":
      actions.ask(message.text);
      return;
    case "stepReply":
      actions.stepReply(message.text);
      return;
    case "goTo":
      actions.goTo({
        turn: message.turn,
        stepIndex: message.stepIndex
      });
      return;
    case "setTarget":
      actions.setTarget(message.target);
      return;
    case "setModel":
      actions.setModel({
        choice: agentChoiceById(message.agent),
        model: message.model === "" ? undefined : message.model
      });
      return;
    case "setEffort":
      actions.setEffort(effortById(message.effort));
      return;
    case "openRecent":
      actions.openRecent(message.id);
      return;
    case "deleteRecent":
      actions.deleteRecent(message.id);
      return;
    case "clearRecents":
      actions.clearRecents();
      return;
    case "narrationFocus":
      actions.narrationFocus(message.sentence);
      return;
    case "openLink": {
      const url = safeLink(message.url);
      if (url !== undefined) {
        actions.openLink(url);
      }

      return;
    }
    case "next":
      actions.next();
      return;
    case "previous":
      actions.previous();
      return;
    case "cancel":
      actions.cancel();
      return;
    case "reset":
      actions.reset();
      return;
    case "mic":
      actions.mic();
      return;
    case "narrate":
      actions.narrate();
      return;
  }
}
