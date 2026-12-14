import { webviewStepSurface } from "@ide-code-walkthrough/shared/host/webview";
import { vi } from "vitest";
import type * as vscode from "vscode";

import { fake } from "@/vscode/test/vscode-mock.ts";
import type { FakeContext } from "@/vscode/test/vscode-mock.ts";
import { StepThread } from "@/vscode/utils/native/step-thread.ts";

export * from "@ide-code-walkthrough/shared/testing";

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
  const step = StepThread.prototype;
  const stepShowStep = step.showStep;
  vi.spyOn(step, "showStep").mockImplementation(function (this: StepThread, view) {
    stepWire.showStep(view);
    stepShowStep.call(this, view);
  });
  const stepShowNarration = step.showNarration;
  vi.spyOn(step, "showNarration").mockImplementation(function (this: StepThread, view) {
    stepWire.showNarration(view);
    stepShowNarration.call(this, view);
  });
  const stepShowNarrationFailed = step.showNarrationFailed;
  vi.spyOn(step, "showNarrationFailed").mockImplementation(function (this: StepThread, view) {
    stepWire.showNarrationFailed(view);
    stepShowNarrationFailed.call(this, view);
  });
  const stepShowClip = step.showClip;
  vi.spyOn(step, "showClip").mockImplementation(function (this: StepThread, view) {
    stepWire.showClip(view);
    stepShowClip.call(this, view);
  });
  return recording;
}
