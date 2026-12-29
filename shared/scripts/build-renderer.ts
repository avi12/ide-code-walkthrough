import { spawnSync } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { clipPlayerFileName } from "@/shared/src/host/os-audio/system/clip-player.ts";
import { rendererFileName } from "@/shared/src/node/diagram/renderer-process.ts";
import { speechFileName } from "@/shared/src/node/speech/speech-process.ts";

const FIRST_ARGUMENT = 2;

/** The native programs a host can ship: the Rust crate in `shared/` and the file Cargo makes of it. */
export const NativePart = {
  /** Draws the diagrams. */
  RENDERER: {
    crate: "native",
    file: rendererFileName(process.platform)
  },
  /** Voice typing where the system has none. */
  SPEECH: {
    crate: "speech",
    file: speechFileName(process.platform)
  },
  /** Plays a clip on the chosen speakers. */
  CLIP_PLAYER: {
    crate: "playback",
    file: clipPlayerFileName(process.platform)
  }
} as const;
type NativePart = (typeof NativePart)[keyof typeof NativePart];

/** Builds a part (`--locked`, so the pinned lockfile ships); returns the path of its file. */
function buildPart({ crate, file }: NativePart) {
  const folder = fileURLToPath(new URL(`../${crate}/`, import.meta.url));
  const { status, error } = spawnSync(
    "cargo",
    ["build", "--release", "--locked", "--manifest-path", `${folder}Cargo.toml`],
    { stdio: "inherit" }
  );
  if (error !== undefined) {
    throw new Error("The native parts are built with Cargo (https://rustup.rs), which was not found.", {
      cause: error
    });
  }

  if (status !== 0) {
    throw new Error(`shared/${crate} failed to build; see Cargo's output above.`);
  }

  return `${folder}target/release/${file}`;
}

/** Builds the parts and copies them into a folder the host ships, which it creates. */
export async function installNativeParts({ folder, parts }: { folder: string; parts: readonly NativePart[] }) {
  await mkdir(folder, { recursive: true });
  for (const part of parts) {
    await copyFile(buildPart(part), `${folder}/${part.file}`);
  }
}

// `bun shared/scripts/build-renderer.ts <folder>` installs every part; with no folder it only builds the renderer
const folder = process.argv[FIRST_ARGUMENT];
if (import.meta.main) {
  if (folder === undefined) {
    buildPart(NativePart.RENDERER);
  } else {
    await installNativeParts({
      folder,
      parts: Object.values(NativePart)
    });
  }
}
