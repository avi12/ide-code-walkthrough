// The `clip-player` binary (`shared/playback`): the one player that takes the speakers to play on, and that lists them.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";

import { z } from "zod";

import { parseJson } from "@/shared/src/agent/tools/json.ts";
import type { ToolCommand } from "@/shared/src/host/os-audio/system/commands.ts";
import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { type OutputDevice, outputDeviceSchema } from "@/shared/src/model.ts";
import { nativeCopy } from "@/shared/src/node/native-copy.ts";

const NAME = "clip-player";
const DEVICE_FLAG = "--device";
const LIST_FLAG = "--list";
/** From its start to the first sound, measured on Windows. */
const LATENCY_MS = 100;
const LIST_TIMEOUT_MS = 5000;

const devicesSchema = z.array(outputDeviceSchema);

/** The binary a host ships, and what the user hears everything on: undefined for the system's default. */
export interface ClipPlayer {
  readonly binary: string;
  readonly device: () => OutputDevice | undefined;
}

/** The file name of the binary on a platform: Cargo names it `clip-player`, with `.exe` on Windows. */
export function clipPlayerFileName(platform: NodeJS.Platform) {
  return (platform === NodePlatform.WINDOWS ? `${NAME}.exe` : NAME) satisfies string;
}

/** Plays a WAV on the chosen device. A build without the binary names a program there is not, so the next tool plays. */
export function clipPlayerCommand({ player, file }: { player: ClipPlayer; file: string }) {
  const { binary } = player;
  const device = player.device();
  return {
    tool: NAME,
    command: existsSync(binary) ? nativeCopy(binary) : binary,
    args: device === undefined ? [file] : [DEVICE_FLAG, device, file],
    latencyMs: LATENCY_MS
  } satisfies ToolCommand;
}

/** The devices sound can be heard on, in the system's order; undefined when this build cannot list them. */
export async function listOutputDevices(binary: string) {
  try {
    const { stdout } = await promisify(execFile)(nativeCopy(binary), [LIST_FLAG], {
      windowsHide: true,
      timeout: LIST_TIMEOUT_MS
    });
    return devicesSchema.safeParse(parseJson(stdout)).data;
  } catch {
    return undefined;
  }
}
