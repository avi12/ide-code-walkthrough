import { spawnSync } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { IS_WINDOWS } from "@/shared/src/host/os-audio/system/platform.ts";
import { MSAL_ADDON_FILE } from "@/shared/src/node/copilot/auth/msal-addon.ts";
import { rendererFileName } from "@/shared/src/node/diagram/renderer-process.ts";
import { speechFileName } from "@/shared/src/node/speech/speech-process.ts";

const FIRST_ARGUMENT = 2;

/** Builds the Rust crate in `shared/<crate>` (`--locked`, so the pinned lockfile ships); returns the path of `file`. */
function buildCrate({ crate, file }: { crate: string; file: string }) {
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

/** Builds the `mermaid-svg` diagram renderer; returns its path. */
function buildRenderer() {
  return buildCrate({
    crate: "native",
    file: rendererFileName(process.platform)
  });
}

/**
 * Builds the renderer, the speech engine of voice typing and, on Windows, the sign-in addon (`msalruntime` runs nowhere
 * else), and copies them into a folder the host ships, which it creates.
 */
export async function installRenderer(folder: string) {
  const renderer = buildRenderer();
  await mkdir(folder, { recursive: true });
  await copyFile(renderer, `${folder}/${rendererFileName(process.platform)}`);
  const speechFile = speechFileName(process.platform);
  await copyFile(
    buildCrate({
      crate: "speech",
      file: speechFile
    }),
    `${folder}/${speechFile}`
  );

  if (IS_WINDOWS) {
    await copyFile(
      buildCrate({
        crate: "msal",
        file: "msal_token.dll"
      }),
      `${folder}/${MSAL_ADDON_FILE}`
    );
  }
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
