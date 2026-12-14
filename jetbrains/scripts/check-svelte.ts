import { spawnSync } from "node:child_process";

/**
 * svelte-check over the entrypoints. svelte-check adds the DOM types to every program, which the
 * reused shared and VS Code sources (Node code, and a markdown file that already fails the VS Code check) do not
 * satisfy, so only what is reported inside this folder counts.
 */
const PROJECTS = ["./entrypoints/tsconfig.json"] as const;
const OUTSIDE_THIS_FOLDER = /^\d+ ERROR "\.\.\\/;
const ERROR_LINE = /^\d+ ERROR /;

let failures = 0;
for (const project of PROJECTS) {
  const { stdout } = spawnSync("bun", ["x", "svelte-check", "--tsconfig", project, "--output", "machine"], {
    encoding: "utf8",
    shell: true
  });
  const own = stdout.split("\n").filter(line => ERROR_LINE.test(line) && !OUTSIDE_THIS_FOLDER.test(line));
  for (const line of own) {
    console.error(line);
  }

  failures += own.length;
}

process.exitCode = failures === 0 ? 0 : 1;
