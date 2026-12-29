import { type OutputDevice, outputDevice } from "@ide-code-walkthrough/shared";
import type { PcmClip } from "@ide-code-walkthrough/shared/audio";
import { readSettings } from "@ide-code-walkthrough/shared/settings";
import type { AudioPlayer } from "intellij-svelte/audio";
import { MediaDeviceKind, mediaDevices } from "intellij-svelte/web-apis";

import { pluginConfig, pluginSettings } from "@/jetbrains/src/config/plugin-settings.ts";

/** What `AudioPlayer` takes for the system's default. */
const DEFAULT_SINK = "";
/** Java lists the default a second time, as a device of its own: on Windows, macOS and Linux. */
const DEFAULT_ALIASES = new Set(["Primary Sound Driver", "Default Audio Device", "default [default]"]);
const CHANGE_EVENT = "devicechange";

function chosenSink() {
  return readSettings(pluginConfig().reader).narration.outputDevice ?? DEFAULT_SINK;
}

async function listOutputDevices() {
  const devices = await mediaDevices.enumerateDevices();
  return devices.flatMap(({ kind, deviceId }) => {
    const isOutput = kind === MediaDeviceKind.AUDIO_OUTPUT && !DEFAULT_ALIASES.has(deviceId);
    return (isOutput && outputDevice(deviceId)) || [];
  });
}

/** Tells the devices there are, now and whenever one is plugged in or out; returns the stop. */
export function watchOutputDevices(onDevices: (devices: readonly OutputDevice[]) => void) {
  let isStopped = false;
  function tell() {
    void listOutputDevices().then(devices => {
      if (!isStopped) {
        onDevices(devices);
      }
    });
  }

  mediaDevices.addEventListener(CHANGE_EVENT, tell);
  tell();
  return () => {
    isStopped = true;
    mediaDevices.removeEventListener(CHANGE_EVENT, tell);
  };
}

/** Loads a player's clip on the chosen speakers, and moves it, playing or not, when others are chosen. */
export function followOutputDevice(player: AudioPlayer) {
  let last = Promise.resolve();
  /** The clip to load, until it is. */
  let waiting: PcmClip | undefined;

  async function moveToChosen() {
    if (waiting === undefined) {
      // One that is gone, or cannot play this clip, leaves it where it is heard now
      await player.setSinkId(chosenSink()).catch(() => undefined);
    }
  }

  async function loadOnChosen(clip: PcmClip) {
    await player.setSinkId(chosenSink());
    try {
      await player.load(clip);
    } catch (error) {
      if (player.sinkId === DEFAULT_SINK) {
        throw error;
      }

      // The chosen one is not connected
      await player.setSinkId(DEFAULT_SINK);
      await player.load(clip);
    }
  }

  const stop = pluginSettings().subscribe(() => {
    last = last.then(moveToChosen);
  });
  return {
    async load(clip: PcmClip) {
      waiting = clip;
      await loadOnChosen(clip);
      waiting = undefined;
      // Another was chosen while it loaded
      await moveToChosen();
    },
    stop
  };
}
