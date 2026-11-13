// Fixtures the voice tests share: a two-step walkthrough, the snapshots around it, and a session store behind the port.
import type {
  AreaName,
  ChatId,
  ChatTurn,
  LineNumber,
  ProjectPath,
  StepCursor,
  TurnId,
  Walkthrough,
  WalkthroughStep
} from "@ide-code-walkthrough/shared";

import { brand, brandOptional } from "@/shared/src/brand.ts";
import { SessionStore } from "@/vscode/src/session/session-store.ts";
import { EMPTY_SNAPSHOT, moveBy, moveTo } from "@/vscode/src/session/snapshot.ts";
import type { SessionSnapshot } from "@/vscode/src/session/snapshot.ts";

import type { ObservableWalkthrough } from "./api-key-voice-engine.ts";

export function turnOf(value: number) {
  return brand<TurnId>(value);
}

export const first: WalkthroughStep = {
  file: brand<ProjectPath>("src/App.ts"),
  lines: {
    start: brand<LineNumber>(10),
    end: brand<LineNumber>(24)
  },
  title: "Entry point",
  explanation: "Starts **here**",
  mermaid: undefined,
  narration: "It starts here.",
  area: brandOptional<AreaName>(undefined),
  focus: []
};

export const second: WalkthroughStep = {
  ...first,
  title: "Router",
  lines: {
    start: brand<LineNumber>(30),
    end: brand<LineNumber>(30)
  },
  narration: "Then it routes."
};

export const walkthrough: Walkthrough = {
  title: "Startup",
  summary: "How it boots",
  steps: [first, second]
};

export const question: ChatTurn = {
  id: turnOf(0),
  role: "user",
  text: "How does startup work?",
  walkthrough: undefined
};
export const answer: ChatTurn = {
  id: turnOf(1),
  role: "agent",
  text: "Here is the walk",
  walkthrough
};

export const asked: SessionSnapshot = {
  ...EMPTY_SNAPSHOT,
  turns: [question],
  isBusy: true
};
export const answered: SessionSnapshot = {
  ...asked,
  turns: [question, answer],
  cursor: {
    turn: turnOf(1),
    stepIndex: 0
  },
  isBusy: false
};

export function movedBy({ snapshot, delta }: { snapshot: SessionSnapshot; delta: number }) {
  return moveBy({
    snapshot,
    delta
  });
}
export function stepAt({ snapshot, cursor }: { snapshot: SessionSnapshot; cursor: StepCursor }) {
  return moveTo({
    snapshot,
    target: cursor
  });
}

export interface FakeWalkthrough extends ObservableWalkthrough {
  readonly store: SessionStore;
  readonly asked: string[];
  readonly replies: {
    readonly text: string;
    readonly target: string;
  }[];
  cancelled: number;
  canReplyToPade: boolean;
}

/** A store loaded with `answered`, behind the same port the host hands the voice engine. */
export function fakeWalkthrough() {
  const store = new SessionStore({
    turnId: turnOf,
    newChatId: () => brand<ChatId>("chat")
  });
  store.update(() => answered);
  const fake: FakeWalkthrough = {
    store,
    asked: [],
    replies: [],
    cancelled: 0,
    canReplyToPade: false,
    get current() {
      return store.current;
    },
    ask(text) {
      fake.asked.push(text);
    },
    next: () =>
      store.update(snapshot =>
        moveBy({
          snapshot,
          delta: 1
        })
      ),
    previous: () =>
      store.update(snapshot =>
        moveBy({
          snapshot,
          delta: -1
        })
      ),
    goTo: cursor =>
      store.update(snapshot =>
        moveTo({
          snapshot,
          target: cursor
        })
      ),
    reply(text, target) {
      fake.replies.push({
        text,
        target
      });
    },
    cancel() {
      fake.cancelled += 1;
    },
    subscribe: listener => store.subscribe(listener)
  };
  return fake;
}
