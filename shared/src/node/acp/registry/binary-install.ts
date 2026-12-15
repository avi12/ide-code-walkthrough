import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

// Fetches and unpacks an agent the registry ships as a program of its own.
import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";

import { downloadBytes } from "./download.ts";
import type { BinaryTarget, RegistryAgent } from "./registry-schema.ts";

const ARCHIVE_NAME = /\.(zip|tar\.gz|tgz|tar\.bz2|tbz2)$/i;
const EXECUTABLE_MODE = 0o755;

/** The registry's name for this machine, such as `windows-x86_64`. */
export function platformKey({ platform, arch }: { platform: NodeJS.Platform; arch: string }) {
  const system = platform === NodePlatform.WINDOWS ? "windows" : platform;
  return `${system}-${arch === "arm64" ? "aarch64" : "x86_64"}`;
}

/** Where `cmd` is inside the unpacked folder; one that leads outside it is refused. */
export function commandPath({ folder, cmd }: { folder: string; cmd: string }) {
  const file = path.join(folder, ...cmd.split(/[\\/]/));
  if (!file.startsWith(`${folder}${path.sep}`)) {
    throw new Error(`The registry names a command outside the agent's folder: ${cmd}`);
  }

  return file;
}

async function unpack({ archive, folder }: { archive: string; folder: string }) {
  const isWindows = process.platform === NodePlatform.WINDOWS;
  const run = promisify(execFile);
  if (isWindows) {
    // Windows' own tar reads zip too; the one Git puts on PATH does not
    const tar = path.join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", "tar.exe");
    await run(tar, ["-xf", archive, "-C", folder], { windowsHide: true });
    return;
  }

  await (archive.endsWith(".zip")
    ? run("unzip", ["-q", archive, "-d", folder])
    : run("tar", ["-xf", archive, "-C", folder]));
}

async function downloaded({
  target: { archive, sha256 },
  signal
}: {
  target: BinaryTarget;
  signal: AbortSignal | undefined;
}) {
  const bytes = await downloadBytes({
    url: archive,
    ...(signal === undefined ? {} : { signal })
  });
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== undefined && sha256.toLowerCase() !== digest) {
    throw new Error(`${archive} does not match the registry's checksum`);
  }

  return bytes;
}

/** The agent's program under `root`, downloaded unless that version is there already. */
export async function installBinary({
  agent,
  target,
  root,
  signal
}: {
  agent: RegistryAgent;
  target: BinaryTarget;
  root: string;
  /** Stops the download; nothing is kept and it throws. */
  signal?: AbortSignal;
}) {
  const folder = path.join(root, agent.id, agent.version);
  const command = commandPath({
    folder,
    cmd: target.cmd
  });
  if (existsSync(command)) {
    return command;
  }

  const partial = `${folder}.partial`;
  await rm(partial, {
    recursive: true,
    force: true
  });
  await mkdir(partial, { recursive: true });

  const bytes = await downloaded({
    target,
    signal
  });
  const fileName = path.posix.basename(new URL(target.archive).pathname);
  const unpacked = commandPath({
    folder: partial,
    cmd: target.cmd
  });
  if (ARCHIVE_NAME.test(fileName)) {
    const archive = path.join(partial, fileName);
    await writeFile(archive, bytes);
    await unpack({
      archive,
      folder: partial
    });
    await rm(archive);
  } else {
    await mkdir(path.dirname(unpacked), { recursive: true });
    await writeFile(unpacked, bytes);
  }

  await chmod(unpacked, EXECUTABLE_MODE);
  await rm(folder, {
    recursive: true,
    force: true
  });
  await rename(partial, folder);
  return command;
}
