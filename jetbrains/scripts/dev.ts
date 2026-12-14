import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { watchInputs } from "@/jetbrains/scripts/watch-inputs.ts";

/**
 * The live loop: the plugin under `dev`, with the plugin's assets written again when their sources change. The
 * developer's own IDE gets every change; with `--sandbox` a sandbox IDE opens instead.
 */
const SANDBOX_FLAG = "--sandbox";
const sandbox = process.argv.includes(SANDBOX_FLAG) ? ` ${SANDBOX_FLAG}` : "";

const inputs = watchInputs();

const plugin = spawn(`bun run intellij-svelte dev${sandbox}`, {
  cwd: fileURLToPath(new URL("..", import.meta.url)),
  stdio: "inherit",
  shell: true
});
plugin.on("exit", code => {
  inputs.stop();
  process.exitCode = code ?? 1;
});
