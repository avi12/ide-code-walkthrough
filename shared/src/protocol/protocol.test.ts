import { readFileSync } from "node:fs";

import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";

import { onMessage, parseChatHostMessage, parseStepHostMessage, parseWebviewMessage } from "./index.ts";
import type { MessageEventSource } from "./index.ts";

function schema(name: string) {
  const document: object = JSON.parse(
    readFileSync(new URL(`../../resources/schemas/${name}.schema.json`, import.meta.url), "utf8")
  );
  return document;
}

const ajv = new Ajv2020({ strict: false });
const webviewSchema = ajv.compile(schema("webview-message"));
const chatSchema = ajv.compile(schema("chat-view"));
const stepSchema = ajv.compile(schema("step-view"));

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
    type: "setTarget",
    target: "PADE"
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
  { type: "next" },
  { type: "previous" },
  { type: "cancel" },
  { type: "reset" },
  { type: "mic" },
  { type: "narrate" }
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
    type: "setTarget",
    target: "NOPE"
  },
  {
    type: "tooltip",
    text: "x"
  }
];

describe("webview messages", () => {
  it.each(webviewSamples)("schema and parser accept %j", sample => {
    expect(webviewSchema(sample)).toBe(true);
    expect(parseWebviewMessage(sample)).toEqual(sample);
  });

  it.each(webviewBad)("schema and parser reject %j", sample => {
    expect(webviewSchema(sample)).toBe(false);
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
        model: ""
      },
      options: [
        {
          agent: "auto",
          agentName: "Auto",
          model: ""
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
    canReplyToPade: false,
    replyTarget: "CHAT",
    isMicEnabled: true,
    voice: {
      isLive: false,
      state: "IDLE",
      captions: [],
      error: null
    }
  }
};

describe("host messages", () => {
  it("accepts a chat state in both the schema and the parser", () => {
    expect(chatSchema(chatState)).toBe(true);
    expect(parseChatHostMessage(chatState)?.type).toBe("state");
  });

  it("rejects a chat state with a bad voice state", () => {
    const bad = {
      ...chatState,
      data: {
        ...chatState.data,
        voice: {
          ...chatState.data.voice,
          state: "idle"
        }
      }
    };
    expect(chatSchema(bad)).toBe(false);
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
    expect(stepSchema(narration)).toBe(true);
    expect(parseStepHostMessage(narration)?.type).toBe("narration");
    expect(stepSchema({ type: "focusReply" })).toBe(true);
    expect(parseStepHostMessage({ type: "focusReply" })).toEqual({ type: "focusReply" });
  });

  it("drops unknown host messages", () => {
    expect(
      parseChatHostMessage({
        type: "step",
        data: {}
      })
    ).toBeUndefined();
    expect(parseStepHostMessage("nope")).toBeUndefined();
  });
});

describe("onMessage", () => {
  it("delivers parsed messages only, and stops after unsubscribe", () => {
    let listener: ((event: { readonly data: unknown }) => void) | undefined;
    const source: MessageEventSource = {
      addEventListener(_type, next) {
        listener = next;
      },
      removeEventListener() {
        listener = undefined;
      }
    };
    const received: string[] = [];
    const stop = onMessage({
      source,
      parse: parseWebviewMessage,
      handler: message => received.push(message.type)
    });
    listener?.({
      data: {
        type: "next"
      }
    });
    listener?.({
      data: {
        type: "bogus"
      }
    });
    expect(received).toEqual(["next"]);
    stop();
    expect(listener).toBeUndefined();
  });
});
