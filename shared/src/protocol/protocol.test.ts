import { describe, expect, it } from "vitest";

import {
  chatViewSchema,
  clipStateSchema,
  definePageMessaging,
  narrationViewSchema,
  parseHostMessage,
  parseWebviewMessage,
  WalkthroughMessage
} from "./index.ts";

const webviewSamples: readonly unknown[] = [
  { type: "ready" },
  {
    type: "ask",
    text: "how?"
  },
  {
    type: "stepReply",
    text: "why?"
  },
  {
    type: "goTo",
    turn: 2,
    stepIndex: 0
  },
  {
    type: "reloadFrom",
    turn: 2,
    step: 1
  },
  {
    type: "requestChange",
    text: "back off"
  },
  {
    type: "setModel",
    agent: "claude",
    model: ""
  },
  {
    type: "setEffort",
    effort: "high"
  },
  {
    type: "openRecent",
    id: "c1"
  },
  {
    type: "deleteRecent",
    id: "c1"
  },
  { type: "clearRecents" },
  {
    type: "narrationFocus",
    sentence: -1
  },
  {
    type: "openLink",
    url: "https://example.com"
  },
  {
    type: "openDiagram",
    source: "flowchart TD\n  A --> B"
  },
  { type: "next" },
  { type: "previous" },
  { type: "cancel" },
  { type: "reset" },
  { type: "mic" },
  { type: "narrate" },
  { type: "toggleEditor" },
  {
    type: "narrateAnswer",
    turn: 1
  },
  {
    type: "clipPlay",
    clip: "step"
  },
  {
    type: "clipPause",
    clip: "answer-3"
  },
  {
    type: "clipStop",
    clip: "step"
  },
  {
    type: "clipSeek",
    clip: "step",
    seconds: 1.5
  }
];

const webviewBad: readonly unknown[] = [
  {},
  { type: "ask" },
  {
    type: "goTo",
    turn: 1,
    stepIndex: -1
  },
  {
    type: "reloadFrom",
    turn: 1,
    step: -1
  },
  {
    type: "setTarget",
    target: "NOPE"
  },
  {
    type: "tooltip",
    text: "x"
  },
  {
    type: "clipPlay",
    clip: "elsewhere"
  },
  {
    type: "clipSeek",
    clip: "step",
    seconds: -1
  }
];

describe("webview messages", () => {
  it.each(webviewSamples)("the parser accepts %j", sample => {
    expect(parseWebviewMessage(sample)).toEqual(sample);
  });

  it.each(webviewBad)("the parser rejects %j", sample => {
    expect(parseWebviewMessage(sample)).toBeUndefined();
  });
});

const chatState = {
  type: "state",
  data: {
    turns: [
      {
        id: 1,
        role: "user",
        text: "how",
        walkthrough: null
      },
      {
        id: 2,
        role: "agent",
        text: "so",
        walkthrough: {
          title: "T",
          summary: "S",
          steps: [
            {
              title: "a",
              location: "src/a.ts:1-2",
              area: {
                id: "frontend",
                label: "Frontend"
              }
            }
          ]
        }
      }
    ],
    cursor: {
      turn: 2,
      stepIndex: 0
    },
    stepCount: 1,
    currentStepTitle: "a",
    isBusy: false,
    progress: null,
    streamingText: "",
    agentName: "Claude",
    model: {
      current: {
        agent: "auto",
        agentName: "Auto",
        model: "",
        modelName: ""
      },
      options: [
        {
          agent: "auto",
          agentName: "Auto",
          model: "",
          modelName: ""
        }
      ]
    },
    effort: {
      current: "",
      levels: [
        {
          id: "low",
          label: "Low"
        }
      ]
    },
    recents: [
      {
        id: "c1",
        title: "x",
        updatedAt: 1,
        agentName: null
      }
    ],
    isAutoRegenerate: false,
    padeStatus: null,
    isMicEnabled: true
  }
};

describe("host messages", () => {
  it("accepts a chat state in both the schema and the parser", () => {
    expect(chatViewSchema.safeParse(chatState.data).success).toBe(true);
    expect(parseHostMessage(chatState)?.type).toBe("state");
  });

  it("accepts the step messages", () => {
    const narration = {
      type: "narration",
      data: {
        key: "1:0:9",
        mimeType: "audio/mpeg",
        audio: "AAAA",
        spans: [
          {
            text: "Hi",
            word: 0
          }
        ],
        starts: [0]
      }
    };
    expect(narrationViewSchema.safeParse(narration.data).success).toBe(true);
    expect(parseHostMessage(narration)?.type).toBe("narration");
    expect(parseHostMessage({ type: "focusReply" })).toEqual({ type: "focusReply" });
  });

  it("drops unknown host messages", () => {
    expect(
      parseHostMessage({
        type: "bogus",
        data: {}
      })
    ).toBeUndefined();
    expect(parseHostMessage("nope")).toBeUndefined();
  });
});

describe("the page's messaging", () => {
  function connected() {
    let listener: ((data: unknown) => void) | undefined;
    const posted: unknown[] = [];
    const messaging = definePageMessaging({
      post: message => posted.push(message),
      listen(next) {
        listener = next;
        return () => {
          listener = undefined;
        };
      }
    });
    return {
      messaging,
      posted,
      arrive: (data: unknown) => listener?.(data),
      isListening: () => listener !== undefined
    };
  }

  it("sends a message flat, under its name", () => {
    const { messaging, posted } = connected();
    messaging.sendMessage(WalkthroughMessage.NEXT);
    messaging.sendMessage(WalkthroughMessage.ASK, {
      text: "How?"
    });
    expect(posted).toEqual([
      {
        type: "next"
      },
      {
        type: "ask",
        text: "How?"
      }
    ]);
  });

  it("delivers only well-formed messages of the name asked for, and stops after unsubscribe", () => {
    const { messaging, arrive, isListening } = connected();
    const received: unknown[] = [];
    const stop = messaging.onMessage(WalkthroughMessage.FOCUS_PROMPT, ({ data }) => received.push(data));
    arrive({
      type: "focusPrompt",
      data: {
        text: null
      }
    });
    arrive({
      type: "focusPrompt"
    });
    arrive({
      type: "state",
      data: {}
    });
    expect(received).toEqual([
      {
        text: null
      }
    ]);
    stop();
    expect(isListening()).toBe(false);
  });
});

describe("clip state", () => {
  const state = {
    type: "clipState",
    data: {
      clip: "answer-2",
      isPlaying: true,
      isEnded: false,
      positionMs: 120.5
    }
  };

  it("is read as sent", () => {
    expect(clipStateSchema.safeParse(state.data).success).toBe(true);
    expect(parseHostMessage(state)).toEqual(state);
  });

  it("is refused when the clip is unknown or the position is no number", () => {
    const unknownClip = {
      ...state,
      data: {
        ...state.data,
        clip: "song"
      }
    };
    const badPosition = {
      ...state,
      data: {
        ...state.data,
        positionMs: "soon"
      }
    };
    expect(parseHostMessage(unknownClip)).toBeUndefined();
    expect(parseHostMessage(badPosition)).toBeUndefined();
  });
});
