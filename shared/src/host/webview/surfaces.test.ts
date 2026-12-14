import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import { createStepMemory } from "@/shared/src/host/webview/step-memory.ts";
import type {
  ChatHostMessage,
  ChatView,
  ClipStateView,
  NarrationFailedView,
  NarrationView,
  StepHostMessage,
  StepKey,
  StepView,
  TurnId
} from "@/shared/src/protocol/index.ts";
import { STEP_CLIP } from "@/shared/src/protocol/index.ts";

import { clipStateTo } from "./surfaces.ts";
import { webviewChatSurface, webviewStepSurface } from "./webview-surfaces.ts";

const TURN = brand<TurnId>(1);
const KEY = brand<StepKey>("step-1");
const CLIP_STATE: ClipStateView = {
  clip: STEP_CLIP,
  isPlaying: true,
  isEnded: false,
  positionMs: 40
};
// Only the field the tests tell the views apart by matters; the surfaces pass a view on as it is
const CHAT_VIEW: ChatView = JSON.parse(`{ "stepCount": 3 }`);
const STEP_VIEW: StepView = JSON.parse(`{ "key": "step-1", "title": "Entry" }`);
const NARRATION: NarrationView = {
  key: KEY,
  mimeType: "audio/mpeg",
  audio: "",
  spans: [],
  starts: []
};
const NARRATION_FAILED: NarrationFailedView = {
  key: KEY,
  message: "No voice."
};

describe("the chat's surface over a line of messages", () => {
  it("says each update as the message the chat page takes", () => {
    const posted: ChatHostMessage[] = [];
    const chat = webviewChatSurface(message => posted.push(message));
    chat.showState(CHAT_VIEW);
    chat.showAnswerNarration({
      turn: TURN,
      mimeType: "audio/mpeg",
      audio: "AAA="
    });
    chat.showAnswerNarrationFailed({
      turn: TURN,
      message: "No voice."
    });
    chat.focusPrompt({ text: "Where?" });
    chat.showClip(CLIP_STATE);
    expect(posted).toEqual([
      {
        type: "state",
        data: CHAT_VIEW
      },
      {
        type: "answerNarration",
        data: {
          turn: TURN,
          mimeType: "audio/mpeg",
          audio: "AAA="
        }
      },
      {
        type: "answerNarrationFailed",
        data: {
          turn: TURN,
          message: "No voice."
        }
      },
      {
        type: "focusPrompt",
        data: {
          text: "Where?"
        }
      },
      {
        type: "clipState",
        data: CLIP_STATE
      }
    ]);
  });
});

describe("the step card's surface over a line of messages", () => {
  it("says each update as the message the step page takes", () => {
    const posted: StepHostMessage[] = [];
    const step = webviewStepSurface(message => posted.push(message));
    step.showStep(STEP_VIEW);
    step.showNarration(NARRATION);
    step.showNarrationFailed(NARRATION_FAILED);
    step.showClip(CLIP_STATE);
    step.focusReply();
    expect(posted).toEqual([
      {
        type: "step",
        data: STEP_VIEW
      },
      {
        type: "narration",
        data: NARRATION
      },
      {
        type: "narrationFailed",
        data: NARRATION_FAILED
      },
      {
        type: "clipState",
        data: CLIP_STATE
      },
      { type: "focusReply" }
    ]);
  });

  it("tells the chat and the step card alike how the clip goes", () => {
    const chat: ChatHostMessage[] = [];
    const step: StepHostMessage[] = [];
    clipStateTo({
      chat: webviewChatSurface(message => chat.push(message)),
      step: webviewStepSurface(message => step.push(message))
    })(CLIP_STATE);
    expect(chat).toEqual([
      {
        type: "clipState",
        data: CLIP_STATE
      }
    ]);
    expect(step).toEqual(chat);
  });
});

describe("StepMemory", () => {
  function remembered() {
    const posted: StepHostMessage[] = [];
    const memory = createStepMemory(webviewStepSurface(message => posted.push(message)));
    return {
      memory,
      posted
    };
  }

  it("passes every update on, and sends the step again to a card that has just loaded", () => {
    const { memory, posted } = remembered();
    memory.showStep(STEP_VIEW);
    memory.showNarration(NARRATION);
    memory.showNarrationFailed(NARRATION_FAILED);
    memory.showClip(CLIP_STATE);
    memory.focusReply();
    expect(posted.map(message => message.type)).toEqual([
      "step",
      "narration",
      "narrationFailed",
      "clipState",
      "focusReply"
    ]);
    memory.resend();
    expect(posted.at(-1)).toEqual({
      type: "step",
      data: STEP_VIEW
    });
  });

  it("has nothing to send again before a step, or once the walkthrough ended", () => {
    const { memory, posted } = remembered();
    memory.resend();
    memory.showStep(STEP_VIEW);
    memory.close();
    memory.resend();
    expect(posted).toHaveLength(1);
  });
});
