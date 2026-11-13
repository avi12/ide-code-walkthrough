import {
  agentId,
  areaId,
  type ChatHostMessage,
  type ChatId,
  type ChatView,
  effortId,
  epochMilliseconds,
  milliseconds,
  type ModelId,
  type ModelOption,
  type StepHostMessage,
  stepKey,
  type TurnId
} from "@ide-code-walkthrough/shared/protocol";

import { brand } from "@/shared/src/brand.ts";

function model({ agent, agentName, name = "" }: { agent: string; agentName: string; name?: string }) {
  return {
    agent: agentId(agent),
    agentName,
    model: brand<ModelId | "">(name)
  } satisfies ModelOption;
}

const MERMAID =
  "flowchart LR\n  A[Webview] -->|postMessage| B[Host]\n  B --> C{Agent}\n  C -->|stream| B\n  B -->|state| A";

const HOUR = 3_600_000;

export const chatView: ChatView = {
  turns: [
    {
      id: brand<TurnId>(1),
      role: "user",
      text: "How does the chat talk to the extension host?",
      walkthrough: null
    },
    {
      id: brand<TurnId>(2),
      role: "agent",
      text: 'The chat is a **webview** that posts typed messages. See [the docs](https://code.visualstudio.com/api/extension-guides/webview) and `postMessage`.\n\n- the host owns the session\n- the page only renders\n\n```ts\nsend({ type: "ask", text });\n```\n\n```mermaid\nsequenceDiagram\n  Page->>Host: ask\n  Host-->>Page: state\n```',
      walkthrough: {
        title: "Webview to host",
        summary: "Three stops: the page, the bridge, the session.",
        steps: [
          {
            title: "Render the chat",
            location: "vscode/webview/chat/App.svelte:12-40",
            area: {
              id: areaId("frontend"),
              label: "Frontend"
            }
          },
          {
            title: "Post a message",
            location: "shared/src/protocol/bridge.ts:20",
            area: {
              id: areaId("shared"),
              label: "Shared"
            }
          },
          {
            title: "Handle it",
            location: "vscode/src/chat-view.ts:5-30",
            area: {
              id: areaId("backend"),
              label: "Backend"
            }
          },
          {
            title: "Store the chat",
            location: "vscode/src/recents.ts:1-9",
            area: {
              id: areaId(""),
              label: "Content script"
            }
          }
        ]
      }
    }
  ],
  cursor: {
    turn: brand<TurnId>(2),
    stepIndex: 1
  },
  stepCount: 4,
  currentStepTitle: "Post a message",
  isBusy: false,
  progress: null,
  streamingText: "",
  agentName: "Claude",
  model: {
    current: model({
      agent: "claude",
      agentName: "Claude",
      name: "claude-sonnet-4-6"
    }),
    options: [
      model({
        agent: "auto",
        agentName: "Auto"
      }),
      model({
        agent: "claude",
        agentName: "Claude"
      }),
      model({
        agent: "claude",
        agentName: "Claude",
        name: "claude-opus-4-8"
      }),
      model({
        agent: "claude",
        agentName: "Claude",
        name: "claude-sonnet-4-6"
      }),
      model({
        agent: "claude",
        agentName: "Claude",
        name: "claude-haiku-4-5"
      }),
      model({
        agent: "codex",
        agentName: "Codex"
      }),
      model({
        agent: "codex",
        agentName: "Codex",
        name: "gpt-5-codex"
      }),
      model({
        agent: "gemini",
        agentName: "Gemini"
      }),
      model({
        agent: "gemini",
        agentName: "Gemini",
        name: "gemini-2.5-flash"
      }),
      model({
        agent: "ollama",
        agentName: "Ollama",
        name: "llama3"
      })
    ]
  },
  effort: {
    current: effortId("high"),
    levels: [
      {
        id: effortId("low"),
        label: "Low"
      },
      {
        id: effortId("medium"),
        label: "Medium"
      },
      {
        id: effortId("high"),
        label: "High"
      },
      {
        id: effortId("xhigh"),
        label: "Extra high"
      },
      {
        id: effortId("max"),
        label: "Max"
      }
    ]
  },
  recents: [
    {
      id: brand<ChatId>("a"),
      title: "How does narration stay in sync with subtitles?",
      updatedAt: epochMilliseconds(Date.now() - 2 * HOUR),
      agentName: "Claude"
    },
    {
      id: brand<ChatId>("b"),
      title: "Where is the agent detected",
      updatedAt: epochMilliseconds(Date.now() - 30 * HOUR),
      agentName: "Codex"
    }
  ],
  canReplyToPade: true,
  replyTarget: "CHAT",
  isMicEnabled: true,
  voice: {
    isLive: true,
    state: "LISTENING",
    captions: [
      {
        speaker: "USER",
        text: "go to the next step",
        isOpen: false
      },
      {
        speaker: "GEMINI",
        text: "Sure, moving on to handling the message",
        isOpen: true
      }
    ],
    error: null
  }
};

export const busyView: ChatView = {
  ...chatView,
  turns: chatView.turns.slice(0, 1),
  cursor: null,
  stepCount: 0,
  currentStepTitle: null,
  isBusy: true,
  progress: "Reading src/chat-view.ts",
  streamingText: 'The page posts **typed** messages.\n\n```walkthrough\n{"steps":[{"startLine":1},{"startLine":9}',
  voice: {
    isLive: false,
    state: "IDLE",
    captions: [],
    error: null
  }
};

export const emptyView: ChatView = {
  ...chatView,
  turns: [],
  cursor: null,
  stepCount: 0,
  currentStepTitle: null,
  recents: [],
  canReplyToPade: false,
  voice: {
    isLive: false,
    state: "IDLE",
    captions: [],
    error: null
  }
};

const SPEECH = "The page posts a typed message. The host reads it and answers with state.";

export const stepMessage: StepHostMessage = {
  type: "step",
  data: {
    key: stepKey("2:1:42"),
    title: "Post a message",
    explanation:
      "`send` wraps `acquireVsCodeApi().postMessage`.\n\n1. The page builds a **typed** message.\n2. The host parses it with `parseWebviewMessage`.\n\n```mermaid\n" +
      MERMAID +
      "\n```",
    mermaid: null,
    location: "shared/src/protocol/bridge.ts:20-31",
    area: {
      id: areaId("shared"),
      label: "Shared"
    },
    index: 1,
    count: 4,
    isNarrationEnabled: true,
    isAutoPlay: false,
    canReplyToPade: true,
    replyTarget: "CHAT"
  }
};

const words = SPEECH.split(" ");

/** Subtitles with timings but no sound, enough to see the highlight styles. */
export const narrationSpans = words.flatMap((word, index) => [
  {
    text: word,
    word: index
  },
  ...(index < words.length - 1
    ? [
        {
          text: " ",
          word: -1
        }
      ]
    : [])
]);
export const narrationStarts = words.map((_, index) => milliseconds(index * 350));

export const narrationMessage: StepHostMessage = {
  type: "narration",
  data: {
    key: stepKey("2:1:42"),
    mimeType: "audio/mpeg",
    audio: "AAAA",
    spans: narrationSpans,
    starts: narrationStarts
  }
};

export function chatMessages(view: ChatView) {
  return {
    type: "state",
    data: view
  } satisfies ChatHostMessage;
}
