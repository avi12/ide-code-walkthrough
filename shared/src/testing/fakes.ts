import { brand } from "@/shared/src/brand.ts";
import type { ClipPlayback } from "@/shared/src/host/audio/host-clip-playback.ts";
// The agent, narration and answer both hosts' tests script; nothing here needs an editor.
import type { AgentBackend, AgentEvent, AgentRequest, NarrationClip, VoiceName } from "@/shared/src/index.ts";
import type { ProgramWatch } from "@/shared/src/node/agents/program-watch.ts";
import { createAgentRegistry } from "@/shared/src/node/index.ts";
import type { NarrationService } from "@/shared/src/node/index.ts";

export const STEP_FILE = "src/app.ts";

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

/** A backend that records what it is asked and does what `respond` says. */
function recordingBackend(respond: (onEvent: (event: AgentEvent) => void) => void) {
  const requests: AgentRequest[] = [];
  const cancelled = { count: 0 };
  return {
    agent: "ollama",
    requests,
    cancelled,
    start({ request, onEvent }) {
      requests.push(request);
      respond(onEvent);
      return {
        cancel() {
          cancelled.count += 1;
        }
      };
    }
  } satisfies FakeBackend;
}

/** A backend that answers every prompt by streaming progress, a text delta and then `answer`. */
export function fakeBackend({ answer, failure }: { answer: string; failure?: string }) {
  return recordingBackend(onEvent => {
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
  });
}

/** A backend whose run never ends until it is cancelled. */
export function holdingBackend() {
  return recordingBackend(() => undefined);
}

/** Watches nothing and never tells of a change: what comes of a look is up to the test. */
export function idleProgramWatch() {
  return {
    arm: () => Promise.resolve(),
    stop() {}
  } satisfies ProgramWatch;
}

/** Only a non-CLI agent resolves, and always to `backend`; no CLI is installed. */
export function registryFor(backend: AgentBackend) {
  return createAgentRegistry({
    detect: () => new Map(),
    nonCliBackend: () => backend,
    watcher: idleProgramWatch
  });
}

export function fakeNarration() {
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
    narrate(request) {
      texts.push(request.text);
      return Promise.resolve({
        kind: "spoken",
        clip
      });
    },
    voices: () =>
      Promise.resolve({
        voices: [
          {
            shortName: brand<VoiceName>("en-US-AriaNeural"),
            locale: "en-US",
            gender: "Female"
          },
          {
            shortName: brand<VoiceName>("fr-FR-DeniseNeural"),
            locale: "fr-FR",
            gender: "Female"
          }
        ],
        signedIn: []
      }),
    forgetClips() {}
  } satisfies NarrationService & { readonly texts: string[] };
}

/** The host's own audio, recording what it was asked instead of playing it. */
export function fakeAudio() {
  const loaded: {
    clip: string;
    audio: Uint8Array;
  }[] = [];
  const commands: {
    type: string;
    clip: string;
  }[] = [];
  return {
    loaded,
    commands,
    audio: {
      load(request) {
        loaded.push(request);
        return Promise.resolve({ kind: "loaded" } as const);
      },
      handle(command) {
        commands.push(command);
      },
      moveOutput() {},
      dispose() {}
    } satisfies ClipPlayback
  };
}
