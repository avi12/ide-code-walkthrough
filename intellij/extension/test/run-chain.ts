/*
 * Builds the extension into .output-test, starts Chrome for Testing headless with that build, a
 * fresh temporary profile, a fake microphone and muted audio, and runs livechain.ts against it.
 * Branded Chrome ignores --load-extension since 137; Chrome for Testing (which puppeteer keeps in
 * ~/.cache/puppeteer/chrome) still honours it. Set CHROME_FOR_TESTING to use another.
 *
 * Only the browser this script started is ever stopped, by its pid.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { debugEndpoint } from "./cdp.ts";
import { CHROME_FOR_TESTING_MISSING, chromeExecutable } from "./chrome-for-testing.ts";

const PACKAGE_DIR = resolve(import.meta.dirname, "..");
const DEBUG_PORT = Number(process.env.CHAIN_DEBUG_PORT ?? 19_334);
const OUT_DIR = ".output-test";
const BROWSER_EXIT_GRACE_MS = 1000;
const PROFILE_REMOVE_RETRIES = 5;
const PROFILE_REMOVE_RETRY_DELAY_MS = 500;
const EXTENSION_DIR = resolve(PACKAGE_DIR, OUT_DIR, "chrome-mv3");
const WINDOW_SIZE = "1600,1000";
const BROWSER_READY_TRIES = 100;
const BROWSER_READY_GAP_MS = 200;

async function isBrowserUp() {
  const response = await fetch(`${debugEndpoint(DEBUG_PORT)}/json/version`).catch(() => null);
  return !!response?.ok;
}

const chrome = chromeExecutable();
if (!chrome) {
  console.log(CHROME_FOR_TESTING_MISSING);
  process.exit(2);
}

console.log("> build");
const build = spawnSync("pnpm exec wxt build", {
  cwd: PACKAGE_DIR,
  shell: true,
  encoding: "utf8",
  env: {
    ...process.env,
    WXT_OUT_DIR: OUT_DIR
  }
});
if (build.status !== 0) {
  console.log(build.stdout, build.stderr);
  process.exit(1);
}

const profile = mkdtempSync(join(tmpdir(), "code-walkthrough-chain-"));
console.log(`> ${chrome}`);
const browser = spawn(
  chrome,
  [
    "--headless=new",
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profile}`,
    `--disable-extensions-except=${EXTENSION_DIR}`,
    `--load-extension=${EXTENSION_DIR}`,
    `--window-size=${WINDOW_SIZE}`,
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
    "--mute-audio",
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank"
  ],
  { stdio: "ignore" }
);

function stopBrowser() {
  if (browser.pid) {
    spawnSync("taskkill", ["/PID", String(browser.pid), "/T", "/F"], { stdio: "ignore" });
  }
}

let exitCode = 1;
try {
  let isUp = false;
  for (let attempt = 0; attempt < BROWSER_READY_TRIES && !isUp; attempt++) {
    isUp = await isBrowserUp();

    if (!isUp) {
      await wait(BROWSER_READY_GAP_MS);
    }
  }

  if (!isUp) {
    throw new Error("Chrome for Testing did not open its debugging port");
  }

  const chain = spawn(process.execPath, [resolve(PACKAGE_DIR, "test", "livechain.ts"), String(DEBUG_PORT)], {
    stdio: "inherit"
  });
  exitCode = await new Promise<number>(resolveExit => chain.on("exit", code => resolveExit(code ?? 1)));
} finally {
  stopBrowser();
  await wait(BROWSER_EXIT_GRACE_MS);
  rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: PROFILE_REMOVE_RETRIES,
    retryDelay: PROFILE_REMOVE_RETRY_DELAY_MS
  });
}
process.exit(exitCode);
