import { spawnSync } from "node:child_process";

/**
 * svelte-check over the entrypoints. svelte-check adds the DOM types to every program, which the
 * reused shared and VS Code sources (Node code, and a markdown file that already fails the VS Code check) do not
 * satisfy, so only what is reported inside this folder counts.
 */
const PROJECT = "./entrypoints/tsconfig.json";
const OUTSIDE_THIS_FOLDER = /^\d+ ERROR "\.\.\\/;
const ERROR_LINE = /^\d+ ERROR /;

const { stdout } = spawnSync("bun", ["x", "svelte-check", "--tsconfig", PROJECT, "--output", "machine"], {
  encoding: "utf8",
  shell: true
});
const own = stdout.split("\n").filter(line => ERROR_LINE.test(line) && !OUTSIDE_THIS_FOLDER.test(line));
for (const line of own) {
  console.error(line);
}

process.exitCode = own.length === 0 ? 0 : 1;
