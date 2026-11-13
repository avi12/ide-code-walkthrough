import type { AgentBackend, AgentEvent, AgentRequest, NarrationClip, VoiceName } from "@ide-code-walkthrough/shared";
import { AgentRegistry } from "@ide-code-walkthrough/shared/node";
import type { NarrationOutcome, NarrationService } from "@ide-code-walkthrough/shared/node";
import type * as vscode from "vscode";

import type { WalkthroughHost } from "@/vscode/src/host/walkthrough-host.ts";

import { FakeWebviewView } from "./vscode-mock.ts";
import type { FakeContext, FakeWebview } from "./vscode-mock.ts";

export const asExtensionContext = (context: FakeContext): vscode.ExtensionContext =>
  context as unknown as vscode.ExtensionContext;

const STEP_FILE = "src/app.ts";

export const APP_LINES: readonly string[] = Array.from({ length: 20 }, (_, index) => `line ${index + 1} of the app`);

const walkthroughJson = JSON.stringify({
  title: "How login works",
  summary: "Two steps.",
  steps: [
    {
      file: STEP_FILE,
      startLine: 3,
      endLine: 6,
      title: "Entry",
      explanation: "It starts **here**.",
      narration: "First sentence. Second sentence.",
      focus: [
        {
          startLine: 3,
          endLine: 4
        },
        {
          startLine: 5,
          endLine: 6
        }
      ]
    },
    {
      file: STEP_FILE,
      startLine: 10,
      endLine: 12,
      title: "Then",
      explanation: "And then.",
      narration: "Done."
    }
  ]
});

export const WALKTHROUGH_ANSWER = `Here is the picture.\n\n\`\`\`walkthrough\n${walkthroughJson}\n\`\`\`\n`;

export interface FakeBackend extends AgentBackend {
  readonly requests: AgentRequest[];
  readonly cancelled: { count: number };
}

/** A backend that answers every prompt by streaming progress, a text delta and then `answer`. */
export const fakeBackend = (answer: string, failure?: string): FakeBackend => {
  const requests: AgentRequest[] = [];
  const cancelled = { count: 0 };
  return {
    agent: "ollama",
    requests,
    cancelled,
    start(request, onEvent) {
      requests.push(request);
      const events: AgentEvent[] = [
        {
          type: "progress",
          text: "Reading the code"
        },
        {
          type: "delta",
          text: "Here is"
        },
        failure === undefined
          ? {
              type: "finished",
              text: answer,
              sessionId: undefined
            }
          : {
              type: "failed",
              message: failure
            }
      ];
      queueMicrotask(() => {
        for (const event of events) {
          onEvent(event);
        }
      });
      return {
        cancel() {
          cancelled.count += 1;
        }
      };
    }
  };
};

/** A backend whose run never ends until it is cancelled. */
export const holdingBackend = (): FakeBackend => {
  const requests: AgentRequest[] = [];
  const cancelled = { count: 0 };
  return {
    agent: "ollama",
    requests,
    cancelled,
    start(request) {
      requests.push(request);
      return {
        cancel() {
          cancelled.count += 1;
        }
      };
    }
  };
};

/** Only a non-CLI agent resolves, and always to `backend`; no CLI is installed. */
export const registryFor = (backend: AgentBackend): AgentRegistry =>
  new AgentRegistry({
    detect: () => new Map(),
    nonCliBackend: () => backend
  });

export const fakeNarration = (): NarrationService & { readonly texts: string[] } => {
  const texts: string[] = [];
  const clip: NarrationClip = {
    mimeType: "audio/mpeg",
    audio: new Uint8Array([1, 2, 3]),
    words: [
      {
        offsetMilliseconds: 0,
        durationMilliseconds: 200,
        text: "First",
        textOffset: 0
      }
    ]
  };
  return {
    texts,
    narrate(request): Promise<NarrationOutcome> {
      texts.push(request.text);
      return Promise.resolve({
        kind: "ready",
        outcome: {
          kind: "spoken",
          clip,
          voice: request.voice
        }
      });
    },
    voices: () =>
      Promise.resolve([
        {
          shortName: "en-US-AriaNeural" as VoiceName,
          locale: "en-US",
          gender: "Female"
        },
        {
          shortName: "fr-FR-DeniseNeural" as VoiceName,
          locale: "fr-FR",
          gender: "Female"
        }
      ])
  };
};

/** Shows the host's chat view the way VS Code does when the sidebar opens; returns the page's side of it. */
export const attachChat = (host: WalkthroughHost): FakeWebview => {
  const view = new FakeWebviewView();
  host.chat.resolveWebviewView(view as unknown as vscode.WebviewView);
  return view.webview;
};
