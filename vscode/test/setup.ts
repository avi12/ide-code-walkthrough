import { RUN_SWAP_NAME, SWAP_NAME } from "@ide-code-walkthrough/shared/session";
import { beforeEach } from "vitest";
import { swapMemory } from "vscode-svelte/entrypoints";

// A host a test disposed keeps its chat for the next one, as across a hot swap; each test starts without one
beforeEach(() => {
  swapMemory(SWAP_NAME).take();
  swapMemory(RUN_SWAP_NAME).take();
});
