import { describe, expect, it } from "vitest";

import type { WebviewMessage } from "@/shared/src/protocol/index.ts";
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

function route(data: unknown) {
  const { calls, actions } = recorder();
  const message: WebviewMessage | undefined = parseWebviewMessage(data);
  if (message !== undefined) {
    routeMessage({
      message,
      actions
    });
  }

  return calls;
}

describe("message validation and routing", () => {
  it("drops malformed and unknown messages before acting", () => {
    expect(route({ type: "ask" })).toEqual([]);
    expect(route({ type: "launchMissiles" })).toEqual([]);
    expect(route("ask")).toEqual([]);
    expect(
      route({
        type: "goTo",
        turn: 1,
        stepIndex: -1
      })
    ).toEqual([]);
  });

  it("routes valid ones", () => {
    expect(
      route({
        type: "ask",
        text: "hi"
      })
    ).toEqual(['ask "hi"']);
    expect(
      route({
        type: "goTo",
        turn: 2,
        stepIndex: 1
      })
    ).toEqual(['goTo {"turn":2,"stepIndex":1}']);
    expect(
      route({
        type: "reloadFrom",
        turn: 2,
        step: 1
      })
    ).toEqual(['reloadFrom {"turn":2,"step":1}']);
    expect(
      route({
        type: "requestChange",
        text: "back off"
      })
    ).toEqual(['requestChange "back off"']);
    expect(
      route({
        type: "setModel",
        agent: "claude",
        model: ""
      })
    ).toEqual(['setModel {"choice":{"kind":"fixed","agent":"claude"}}']);
    expect(
      route({
        type: "setModel",
        agent: "auto",
        model: "x"
      })
    ).toEqual(['setModel {"choice":{"kind":"auto"},"model":"x"}']);
    expect(
      route({
        type: "setEffort",
        effort: ""
      })
    ).toEqual(["setEffort {}"]);
    expect(
      route({
        type: "setEffort",
        effort: "high"
      })
    ).toEqual(['setEffort {"effort":"high"}']);
  });

  it("only opens plain web links", () => {
    expect(
      route({
        type: "openLink",
        url: "https://example.com/a"
      })
    ).toEqual(["openLink https://example.com/a"]);
    expect(
      route({
        type: "openLink",
        url: "file:///etc/passwd"
      })
    ).toEqual([]);
    expect(
      route({
        type: "openLink",
        url: "command:workbench.action.reloadWindow"
      })
    ).toEqual([]);
    expect(safeLink("javascript:alert(1)")).toBeUndefined();
  });

  it("opens a diagram the page asks for by its source", () => {
    expect(
      route({
        type: "openDiagram",
        source: "flowchart TD\n  A --> B"
      })
    ).toEqual([String.raw`openDiagram "flowchart TD\n  A --> B"`]);
    expect(route({ type: "openDiagram" })).toEqual([]);
  });
});
