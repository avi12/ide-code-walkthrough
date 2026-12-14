import { TONE_MP3_BASE64 } from "@/shared/src/audio/tone-fixture.ts";

/** What the fake `AudioPlayer` of the framework was asked, in order. */
export const playerLog: string[] = [];

/** The `AudioPlayer` of the framework as far as the clips use it: the clock is the test's. */
export class FakePlayer extends EventTarget {
  static readonly instances: FakePlayer[] = [];
  currentTime = 0;
  isPaused = true;
  isEnded = false;
  loaded:
    | {
        sampleRate: number;
        channels: number;
        bytes: number;
      }
    | undefined;
  isClosed = false;

  constructor() {
    super();
    FakePlayer.instances.push(this);
  }

  get paused() {
    return this.isPaused;
  }

  get ended() {
    return this.isEnded;
  }

  load({ pcm, sampleRate, channels }: { pcm: Uint8Array; sampleRate: number; channels: number }) {
    this.loaded = {
      sampleRate,
      channels,
      bytes: pcm.length
    };
    playerLog.push("load");
    return Promise.resolve();
  }

  play() {
    this.isPaused = false;
    playerLog.push("play");
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  }

  pause() {
    this.isPaused = true;
    playerLog.push("pause");
    this.dispatchEvent(new Event("pause"));
  }

  finish() {
    this.isPaused = true;
    this.isEnded = true;
    this.dispatchEvent(new Event("ended"));
  }

  close() {
    this.isClosed = true;
  }
}

/** The framework's audio module, replaced for a test: the player is fake. */
export const audioModule = {
  AudioPlayer: FakePlayer
};

export const TONE_AUDIO = TONE_MP3_BASE64;
