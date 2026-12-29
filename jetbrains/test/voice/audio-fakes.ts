import { TONE_MP3_BASE64 } from "@/shared/src/audio/tone-fixture.ts";

/** The devices the fake speakers have; any other cannot be played on. */
export const connectedDevices = new Set<string>();

/** The plugin's settings, which the clips read the chosen device from. */
export const fakeSettings = {
  values: {} as const satisfies Record<string, unknown>,
  listeners: new Set<() => void>(),
  choose(values: Record<string, unknown>) {
    Object.assign(fakeSettings, { values });
    for (const listener of fakeSettings.listeners) {
      listener();
    }
  }
};

/** The plugin's settings module, replaced for a test: the document is `fakeSettings`. */
export const settingsModule = {
  pluginConfig: () => ({
    reader: {
      get: (key: string) => new Map<string, unknown>(Object.entries(fakeSettings.values)).get(key)
    }
  }),
  pluginSettings: () => ({
    subscribe(listener: () => void) {
      fakeSettings.listeners.add(listener);
      listener();
      return () => fakeSettings.listeners.delete(listener);
    }
  })
};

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
  sinkId = "";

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

  #hasDevice(device: string) {
    return device === "" || connectedDevices.has(device);
  }

  setSinkId(device: string) {
    const isRefused = this.loaded !== undefined && !this.#hasDevice(device);
    if (isRefused) {
      return Promise.reject(new Error("No such device"));
    }

    this.sinkId = device;
    return Promise.resolve();
  }

  load({ pcm, sampleRate, channels }: { pcm: Uint8Array; sampleRate: number; channels: number }) {
    if (!this.#hasDevice(this.sinkId)) {
      return Promise.reject(new Error("No such device"));
    }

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
