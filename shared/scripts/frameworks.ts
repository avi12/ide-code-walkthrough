import { spawnSync } from "node:child_process";
import { existsSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Which copy of the two UI frameworks the plugins run on: the npm release (`bun.lock`), or the checkouts beside this
 * repository, for testing unreleased framework changes. Linking points the workspace's `node_modules` entry at the checkout
 * (`bun link` cannot: linking one workspace reinstalls the other), never touches `package.json` or `bun.lock`, and
 * `bun install` puts the npm release back.
 *
 * `bun shared/scripts/frameworks.ts local|npm|status`
 */
const REPOSITORY = fileURLToPath(new URL("../../", import.meta.url));
const COMMAND_ARGUMENT = 2;

/** A framework and the plugin workspace that uses it. */
const FRAMEWORKS = [
  {
    name: "intellij-svelte",
    workspace: "jetbrains"
  },
  {
    name: "vscode-svelte",
    workspace: "vscode"
  }
] as const;

type Framework = (typeof FRAMEWORKS)[number];

/** What the script was asked to do. */
const Mode = {
  LOCAL: "local",
  NPM: "npm",
  STATUS: "status"
} as const;

type Mode = (typeof Mode)[keyof typeof Mode];

/** Runs `bun` in a folder, with its output on this terminal; whether it succeeded. */
function runBun({ folder, args }: { folder: string; args: string[] }) {
  return (
    spawnSync("bun", args, {
      cwd: folder,
      stdio: "inherit",
      shell: true
    }).status === 0
  );
}

/** The workspace's `node_modules` entry for the framework. */
function installedPathOf(framework: Framework) {
  return path.join(REPOSITORY, framework.workspace, "node_modules", framework.name);
}

/** The checkout beside this repository, or `undefined` when there is none. */
function checkoutOf(framework: Framework) {
  const folder = path.join(REPOSITORY, "..", framework.name);
  return existsSync(folder) ? folder : undefined;
}

/** Where the workspace's copy of the framework really lives: `npm` inside `node_modules`, otherwise the checkout. */
function sourceOf(framework: Framework) {
  const installed = installedPathOf(framework);
  if (!existsSync(installed)) {
    return "missing";
  }

  return realpathSync(installed).includes(`${path.sep}node_modules${path.sep}`) ? Mode.NPM : Mode.LOCAL;
}

/** Prints which copy each plugin runs on. */
function printStatus() {
  for (const framework of FRAMEWORKS) {
    console.log(`${framework.workspace}: ${framework.name} from ${sourceOf(framework)}`);
  }
}

/** Points each workspace at its checkout; false when a checkout is missing. */
function linkLocal() {
  return FRAMEWORKS.every(framework => {
    const checkout = checkoutOf(framework);
    if (checkout === undefined) {
      console.error(`${framework.name}: no checkout at ../${framework.name}`);
      return false;
    }

    const installed = installedPathOf(framework);
    // Only ever the link itself: never recursive, so nothing behind a link is deleted
    rmSync(installed, { force: true });
    symlinkSync(checkout, installed, "junction");
    return true;
  });
}

/** Puts the npm releases from `bun.lock` back. */
function installFromLock() {
  return runBun({
    folder: REPOSITORY,
    args: ["install"]
  });
}

/** Reads the mode from the command line. */
function readMode() {
  const argument = process.argv[COMMAND_ARGUMENT] ?? Mode.STATUS;
  return Object.values(Mode).find((mode): mode is Mode => mode === argument);
}

const mode = readMode();
if (mode === undefined) {
  console.error("Usage: bun shared/scripts/frameworks.ts local|npm|status");
  process.exitCode = 1;
} else {
  const isDone = {
    [Mode.LOCAL]: linkLocal,
    [Mode.NPM]: installFromLock,
    [Mode.STATUS]: () => true
  }[mode]();
  printStatus();
  process.exitCode = isDone ? 0 : 1;
}
