import { webviewStepSurface } from "@ide-code-walkthrough/shared/host/webview";
import { vi } from "vitest";
import type * as vscode from "vscode";

import { fake } from "@/vscode/test/vscode-mock.ts";
import type { FakeContext } from "@/vscode/test/vscode-mock.ts";
import { StepThread } from "@/vscode/utils/native/step-thread.ts";

export * from "@ide-code-walkthrough/shared/testing";

/** The step thread's own methods, taken once: spying again on a method already spied on must still reach these. */
const ORIGINAL_STEP_METHODS = {
  showStep: StepThread.prototype.showStep,
  showNarration: StepThread.prototype.showNarration,
  showNarrationFailed: StepThread.prototype.showNarrationFailed,
  showClip: StepThread.prototype.showClip
} as const;

export const APP_LINES: readonly string[] = Array.from({ length: 20 }, (_, index) => `line ${index + 1} of the app`);

export function asExtensionContext(context: FakeContext) {
  return context as unknown as vscode.ExtensionContext;
}

/**
 * Opens the chat view of the host just built, which records what the host sends it and sends it what its page would;
 * what the step surface is told is recorded beside it, as the messages a step card would get.
 */
export function attachChat() {
  const recording = fake.resolveChatView().webview;
  const stepWire = webviewStepSurface(message => {
    void recording.postMessage(message);
  });
  vi.spyOn(StepThread.prototype, "showStep").mockImplementation(function (this: StepThread, view) {
    stepWire.showStep(view);
    ORIGINAL_STEP_METHODS.showStep.call(this, view);
  });
  vi.spyOn(StepThread.prototype, "showNarration").mockImplementation(function (this: StepThread, view) {
    stepWire.showNarration(view);
    ORIGINAL_STEP_METHODS.showNarration.call(this, view);
  });
  vi.spyOn(StepThread.prototype, "showNarrationFailed").mockImplementation(function (this: StepThread, view) {
    stepWire.showNarrationFailed(view);
    ORIGINAL_STEP_METHODS.showNarrationFailed.call(this, view);
  });
  vi.spyOn(StepThread.prototype, "showClip").mockImplementation(function (this: StepThread, view) {
    stepWire.showClip(view);
    ORIGINAL_STEP_METHODS.showClip.call(this, view);
  });
  return recording;
}
