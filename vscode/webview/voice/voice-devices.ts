// The microphone and the speakers of a voice conversation, in the chat page: the host owns the session and the socket.
import {
  base64ToBytes,
  bytesToBase64,
  floatToPcm16,
  pcm16Bytes,
  pcm16ToFloat,
  toMicFormat
} from "@ide-code-walkthrough/shared/voice/audio";

import { PlaybackState } from "./playback-state.ts";

const MIC_SAMPLE_RATE = 16_000;
const SPEAKER_SAMPLE_RATE = 24_000;

export type DevicesOpening =
  | { readonly kind: "opened" }
  | {
      readonly kind: "unavailable";
      readonly reason: string;
    };

export interface DeviceHandlers {
  /** Base64 of 16-bit little-endian PCM at 16 kHz. */
  readonly onChunk: (pcm: string) => void;
  readonly onSpeaking: (isSpeaking: boolean) => void;
}

function reasonOf(error: unknown) {
  if (error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError")) {
    return "The microphone is blocked: VS Code did not give the chat page access to it.";
  }

  if (error instanceof DOMException && error.name === "NotFoundError") {
    return "No microphone found.";
  }

  return error instanceof Error ? `Could not open the microphone: ${error.message}` : "Could not open the microphone.";
}

export class VoiceDevices {
  readonly #handlers: DeviceHandlers;
  readonly #playback = new PlaybackState();
  readonly #playing = new Set<AudioBufferSourceNode>();
  #stream: MediaStream | undefined;
  #capture: AudioContext | undefined;
  #speaker: AudioContext | undefined;
  #nextStart = 0;

  constructor(handlers: DeviceHandlers) {
    this.#handlers = handlers;
  }

  async open(workletUri: string) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      this.#stream = stream;
      const capture = new AudioContext({ sampleRate: MIC_SAMPLE_RATE });
      this.#capture = capture;
      await capture.audioWorklet.addModule(workletUri);
      const node = new AudioWorkletNode(capture, "mic-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 0
      });
      node.port.onmessage = (event: MessageEvent<unknown>) => {
        if (event.data instanceof Float32Array) {
          const bytes = toMicFormat({
            bytes: pcm16Bytes(floatToPcm16(event.data)),
            fromRate: capture.sampleRate
          });
          this.#handlers.onChunk(bytesToBase64(bytes));
        }
      };
      capture.createMediaStreamSource(stream).connect(node);
      this.#speaker = new AudioContext({ sampleRate: SPEAKER_SAMPLE_RATE });
      await Promise.all([capture.resume(), this.#speaker.resume()]);
      return { kind: "opened" } satisfies DevicesOpening;
    } catch (error) {
      this.close();
      return {
        kind: "unavailable",
        reason: reasonOf(error)
      } satisfies DevicesOpening;
    }
  }

  play(pcm: string) {
    const speaker = this.#speaker;
    if (speaker === undefined) {
      return;
    }

    const samples = pcm16ToFloat(base64ToBytes(pcm));
    const buffer = speaker.createBuffer(1, Math.max(1, samples.length), SPEAKER_SAMPLE_RATE);
    buffer.copyToChannel(Float32Array.from(samples), 0);
    const source = speaker.createBufferSource();
    source.buffer = buffer;
    source.connect(speaker.destination);
    const start = Math.max(speaker.currentTime, this.#nextStart);
    this.#nextStart = start + buffer.duration;
    this.#playing.add(source);

    if (this.#playback.chunkQueued()) {
      this.#handlers.onSpeaking(true);
    }

    source.onended = () => {
      const isStillOwed = this.#playing.delete(source);
      const isChunkDone = isStillOwed && this.#playback.chunkEnded();
      if (isChunkDone) {
        this.#handlers.onSpeaking(false);
      }
    };
    source.start(start);
  }

  /** Drops everything queued, as when the user talks over Gemini. */
  flush() {
    const sources = [...this.#playing];
    this.#playing.clear();
    this.#nextStart = 0;
    for (const source of sources) {
      source.onended = null;
      source.stop();
    }

    if (this.#playback.cleared()) {
      this.#handlers.onSpeaking(false);
    }
  }

  close() {
    this.flush();
    for (const track of this.#stream?.getTracks() ?? []) {
      track.stop();
    }
    this.#stream = undefined;
    void this.#capture?.close();
    void this.#speaker?.close();
    this.#capture = undefined;
    this.#speaker = undefined;
  }
}
