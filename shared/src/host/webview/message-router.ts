import type { AgentChoice, ChatId, Effort, ModelId, TurnId } from "@/shared/src/index.ts";
import { effortById } from "@/shared/src/index.ts";
import { AGENT_DEFAULT_MODEL } from "@/shared/src/protocol/index.ts";
import type { ChoiceScope } from "@/shared/src/protocol/index.ts";
import type { WebviewMessage } from "@/shared/src/protocol/index.ts";
import { WalkthroughMessage } from "@/shared/src/protocol/messaging/protocol-map.ts";
import { agentChoiceById } from "@/shared/src/settings/index.ts";

/** What a page can make the host do; `routeMessage` maps every message to exactly one of these. */
export interface HostActions {
  ready(): void;
  ask(text: string): void;
  stepReply(text: string): void;
  goTo({ turn, stepIndex }: { turn: TurnId; stepIndex: number }): void;
  reloadFrom({ turn, step }: { turn: TurnId; step: number }): void;
  requestChange(text: string): void;
  setAutoRegenerate(isOn: boolean): void;
  refreshPade(): void;
  setModel({
    choice,
    model,
    scope
  }: {
    choice: AgentChoice;
    model: ModelId | undefined;
    scope?: ChoiceScope | undefined;
  }): void;
  setEffort({ effort, scope }: { effort: Effort | undefined; scope?: ChoiceScope | undefined }): void;
  addAgent(): void;
  manageModels(): void;
  openRecent(id: ChatId): void;
  deleteRecent(id: ChatId): void | Promise<void>;
  clearRecents(): void;
  narrationFocus(sentence: number): void;
  openLink(url: URL): void;
  openDiagram(source: string): void;
  next(): void;
  previous(): void;
  cancel(): void;
  reset(): void;
  mic(): void;
  narrate(): void;
  narrateAnswer(turn: TurnId): void;
  toggleEditor(): void;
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
    case WalkthroughMessage.READY:
      actions.ready();
      return;
    case WalkthroughMessage.ASK:
      actions.ask(message.text);
      return;
    case WalkthroughMessage.STEP_REPLY:
      actions.stepReply(message.text);
      return;
    case WalkthroughMessage.GO_TO:
      actions.goTo({
        turn: message.turn,
        stepIndex: message.stepIndex
      });
      return;
    case WalkthroughMessage.RELOAD_FROM:
      actions.reloadFrom({
        turn: message.turn,
        step: message.step
      });
      return;
    case WalkthroughMessage.REQUEST_CHANGE:
      actions.requestChange(message.text);
      return;
    case WalkthroughMessage.SET_AUTO_REGENERATE:
      actions.setAutoRegenerate(message.isOn);
      return;
    case WalkthroughMessage.REFRESH_PADE:
      actions.refreshPade();
      return;
    case WalkthroughMessage.SET_MODEL:
      actions.setModel({
        choice: agentChoiceById(message.agent),
        model: message.model === AGENT_DEFAULT_MODEL ? undefined : message.model,
        scope: message.scope
      });
      return;
    case WalkthroughMessage.SET_EFFORT:
      actions.setEffort({
        effort: effortById(message.effort),
        scope: message.scope
      });
      return;
    case WalkthroughMessage.ADD_AGENT:
      actions.addAgent();
      return;
    case WalkthroughMessage.MANAGE_MODELS:
      actions.manageModels();
      return;
    case WalkthroughMessage.OPEN_RECENT:
      actions.openRecent(message.id);
      return;
    case WalkthroughMessage.DELETE_RECENT:
      void actions.deleteRecent(message.id);
      return;
    case WalkthroughMessage.CLEAR_RECENTS:
      actions.clearRecents();
      return;
    case WalkthroughMessage.NARRATION_FOCUS:
      actions.narrationFocus(message.sentence);
      return;
    case WalkthroughMessage.OPEN_LINK: {
      const url = safeLink(message.url);
      if (url !== undefined) {
        actions.openLink(url);
      }

      return;
    }
    case WalkthroughMessage.OPEN_DIAGRAM:
      actions.openDiagram(message.source);
      return;
    case WalkthroughMessage.NEXT:
      actions.next();
      return;
    case WalkthroughMessage.PREVIOUS:
      actions.previous();
      return;
    case WalkthroughMessage.CANCEL:
      actions.cancel();
      return;
    case WalkthroughMessage.RESET:
      actions.reset();
      return;
    case WalkthroughMessage.MIC:
      actions.mic();
      return;
    // Only the host that draws the card in a box of a fixed height takes it, before it gets here
    case WalkthroughMessage.CARD_HEIGHT:
      return;
    case WalkthroughMessage.NARRATE:
      actions.narrate();
      return;
    case WalkthroughMessage.NARRATE_ANSWER:
      actions.narrateAnswer(message.turn);
      return;
    case WalkthroughMessage.TOGGLE_EDITOR:
      actions.toggleEditor();
      return;
  }
}
