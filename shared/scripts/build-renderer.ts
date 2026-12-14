import { spawnSync } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { MSAL_ADDON_FILE } from "@/shared/src/node/copilot/auth/msal-addon.ts";
import { rendererFileName } from "@/shared/src/node/diagram/renderer-process.ts";
import { speechFileName } from "@/shared/src/node/speech/speech-process.ts";

const MANIFEST = fileURLToPath(new URL("../native/Cargo.toml", import.meta.url));
const RELEASE_FOLDER = fileURLToPath(new URL("../native/target/release/", import.meta.url));
const FIRST_ARGUMENT = 2;
const CARGO = "cargo";
const CARGO_BUILD = ["build", "--release", "--locked", "--manifest-path"];
const MSAL_MANIFEST = fileURLToPath(new URL("../msal/Cargo.toml", import.meta.url));
const SPEECH_MANIFEST = fileURLToPath(new URL("../speech/Cargo.toml", import.meta.url));
const SPEECH_RELEASE_FOLDER = fileURLToPath(new URL("../speech/target/release/", import.meta.url));
const MSAL_BUILT = fileURLToPath(new URL("../msal/target/release/msal_token.dll", import.meta.url));

/** Builds the `mermaid-svg` renderer with Cargo (`--locked`, so the pinned lockfile is what ships); returns its path. */
export function buildRenderer() {
  const { status, error } = spawnSync(CARGO, [...CARGO_BUILD, MANIFEST], {
    stdio: "inherit"
  });
  if (error !== undefined) {
    throw new Error("The diagram renderer is built with Cargo (https://rustup.rs), which was not found.", {
      cause: error
    });
  }

  if (status !== 0) {
    throw new Error("The diagram renderer failed to build; see Cargo's output above.");
  }

  return `${RELEASE_FOLDER}${rendererFileName(process.platform)}`;
}

/** Builds the `speech-to-text` engine of voice typing, on every platform; returns its path. */
function buildSpeech() {
  const { status } = spawnSync(CARGO, [...CARGO_BUILD, SPEECH_MANIFEST], {
    stdio: "inherit"
  });
  if (status !== 0) {
    throw new Error("The speech engine failed to build; see Cargo's output above.");
  }

  return `${SPEECH_RELEASE_FOLDER}${speechFileName(process.platform)}`;
}

/** A Windows-only part: `msalruntime` runs nowhere else. */
async function installWindowsPart({
  manifest,
  built,
  installed
}: {
  manifest: string;
  built: string;
  installed: string;
}) {
  if (process.platform !== NodePlatform.WINDOWS) {
    return;
  }

  const { status } = spawnSync(CARGO, [...CARGO_BUILD, manifest], {
    stdio: "inherit"
  });
  if (status !== 0) {
    throw new Error(`${manifest} failed to build; see Cargo's output above.`);
  }

  await copyFile(built, installed);
}

/**
 * Builds the renderer and the speech engine and copies them into a folder the host ships, which it creates; returns the
 * renderer copy's path.
 */
export async function installRenderer(folder: string) {
  const built = buildRenderer();
  await mkdir(folder, { recursive: true });
  const installed = `${folder}/${rendererFileName(process.platform)}`;
  await copyFile(built, installed);
  await copyFile(buildSpeech(), `${folder}/${speechFileName(process.platform)}`);
  await installWindowsPart({
    manifest: MSAL_MANIFEST,
    built: MSAL_BUILT,
    installed: `${folder}/${MSAL_ADDON_FILE}`
  });
  return installed;
}

// `bun shared/scripts/build-renderer.ts <folder>` installs it; with no folder it only builds it
const folder = process.argv[FIRST_ARGUMENT];
if (import.meta.main) {
  if (folder === undefined) {
    buildRenderer();
  } else {
    await installRenderer(folder);
  }
}
