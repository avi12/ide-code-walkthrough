import { describe, expect, it } from "vitest";

import { parseWebviewMessage } from "@/shared/src/protocol/index.ts";

import { routeMessage, safeLink } from "./message-router.ts";
import type { HostActions } from "./message-router.ts";

function recorder() {
  const calls: string[] = [];
  function record(name: string) {
    return (...args: unknown[]) => {
      calls.push(
        [name, ...args.map(arg => (arg instanceof URL ? arg.href : (JSON.stringify(arg) ?? "undefined")))].join(" ")
      );
    };
  }
  const actions: HostActions = {
    ready: record("ready"),
    ask: record("ask"),
    stepReply: record("stepReply"),
    goTo: record("goTo"),
    reloadFrom: record("reloadFrom"),
    requestChange: record("requestChange"),
    setAutoRegenerate: record("setAutoRegenerate"),
    refreshPade: record("refreshPade"),
    setModel: record("setModel"),
    setEffort: record("setEffort"),
    addAgent: record("addAgent"),
    manageModels: record("manageModels"),
    openRecent: record("openRecent"),
    deleteRecent: record("deleteRecent"),
    clearRecents: record("clearRecents"),
    narrationFocus: record("narrationFocus"),
    openLink: record("openLink"),
    openDiagram: record("openDiagram"),
    next: record("next"),
    previous: record("previous"),
    cancel: record("cancel"),
    reset: record("reset"),
    mic: record("mic"),
    narrate: record("narrate"),
    narrateAnswer: record("narrateAnswer"),
    toggleEditor: record("toggleEditor")
  };
  return {
    calls,
    actions
  };
}

/** What a page's message, as JSON, makes the host do. */
function route(json: string) {
  const { calls, actions } = recorder();
  const message = parseWebviewMessage(JSON.parse(json));
  if (message !== undefined) {
    routeMessage({
      message,
      actions
    });
  }

  return calls;
}

describe("message validation and routing", () => {
  it.each([
    '{"type":"ask"}',
    '{"type":"launchMissiles"}',
    '"ask"',
    '{"type":"goTo","turn":1,"stepIndex":-1}',
    '{"type":"openDiagram"}'
  ])("drops the malformed or unknown %s before acting", json => {
    expect(route(json)).toEqual([]);
  });

  it.each([
    ['{"type":"ask","text":"hi"}', 'ask "hi"'],
    ['{"type":"goTo","turn":2,"stepIndex":1}', 'goTo {"turn":2,"stepIndex":1}'],
    ['{"type":"reloadFrom","turn":2,"step":1}', 'reloadFrom {"turn":2,"step":1}'],
    ['{"type":"requestChange","text":"back off"}', 'requestChange "back off"'],
    ['{"type":"setModel","agent":"claude","model":""}', 'setModel {"choice":{"kind":"fixed","agent":"claude"}}'],
    ['{"type":"setModel","agent":"auto","model":"x"}', 'setModel {"choice":{"kind":"auto"},"model":"x"}'],
    ['{"type":"setEffort","effort":""}', "setEffort {}"],
    ['{"type":"setEffort","effort":"high"}', 'setEffort {"effort":"high"}'],
    [
      String.raw`{"type":"openDiagram","source":"flowchart TD\n  A --> B"}`,
      String.raw`openDiagram "flowchart TD\n  A --> B"`
    ],
    ['{"type":"openLink","url":"https://example.com/a"}', "openLink https://example.com/a"]
  ])("routes %s", (json, call) => {
    expect(route(json)).toEqual([call]);
  });

  it.each(["file:///etc/passwd", "command:workbench.action.reloadWindow", "javascript:alert(1)"])(
    "does not open %s, which is no plain web link",
    url => {
      expect(safeLink(url)).toBeUndefined();
      expect(route(`{"type":"openLink","url":"${url}"}`)).toEqual([]);
    }
  );
});
