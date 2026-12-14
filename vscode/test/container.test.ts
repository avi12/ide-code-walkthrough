import { describe, expect, it } from "vitest";

import { manifest } from "@/vscode/test/manifest.ts";
import { CHAT_VIEW_ID } from "@/vscode/utils/chat/names.ts";

const { contributes } = manifest;

// VS Code shows a container, and fills it with the views moved into it, only while the container lists a view that is
// not hidden: with none, a cold start leaves a generic placeholder where the container's icon was
describe("the Code Walkthrough container", () => {
  const containers = Object.values(contributes.viewsContainers).flat();

  it("lists a view that is not hidden, in every container the manifest contributes", () => {
    expect(containers.length).toBeGreaterThan(0);
    for (const { id } of containers) {
      const shown = (contributes.views[id] ?? []).filter(view => view.visibility !== "hidden");
      expect(shown.length, `container ${id}`).toBeGreaterThan(0);
    }
  });

  it("holds the chat, a webview view", () => {
    expect(contributes.views["codeWalkthrough"]).toEqual([
      expect.objectContaining({
        id: CHAT_VIEW_ID,
        type: "webview"
      })
    ]);
  });

  it("contributes nothing to VS Code's chat", () => {
    expect(Object.keys(contributes).filter(key => /chat|languageModel/i.test(key))).toEqual([]);
  });
});
