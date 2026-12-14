import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import type { HostActions } from "@/shared/src/host/webview/message-router.ts";
import type { ChatId, TurnId } from "@/shared/src/index.ts";
import type { WalkthroughSession } from "@/shared/src/session/index.ts";

type Forwarded =
  | "next"
  | "previous"
  | "goTo"
  | "cancel"
  | "reset"
  | "ask"
  | "stepReply"
  | "openRecent"
  | "narrationFocus"
  | "openLink"
  | "addAgent"
  | "manageModels"
  | "openDiagram";

/** The actions a host only passes on, to the session or to the editor; `createCoreHost` adds the ones it acts on. */
export function forwardedActions({ ports, session }: { ports: HostPorts; session: WalkthroughSession }) {
  return {
    next() {
      session.next();
    },
    previous() {
      session.previous();
    },
    goTo({ turn, stepIndex }: { turn: TurnId; stepIndex: number }) {
      session.goTo({
        turn,
        stepIndex
      });
    },
    cancel() {
      session.cancel();
    },
    reset() {
      session.reset();
    },
    ask(text: string) {
      void session.ask(text);
    },
    stepReply(text: string) {
      void session.reply(text);
    },
    openRecent(id: ChatId) {
      void session.openChat(id);
    },
    narrationFocus(sentence: number) {
      void ports.presenter?.focusSentence(sentence);
    },
    openLink(url: URL) {
      void ports.openExternal(url.toString());
    },
    addAgent() {
      ports.addAgent?.();
    },
    manageModels() {
      ports.manageModels?.();
    },
    openDiagram(source: string) {
      void ports.openDiagram?.(source);
    }
  } satisfies Pick<HostActions, Forwarded>;
}
