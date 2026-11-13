import type { WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { parseWebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { describe, expect, it } from "vitest";

import { contentSecurityPolicy, newNonce, webviewHtml } from "./html.ts";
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
    setTarget: record("setTarget"),
    setModel: record("setModel"),
    setEffort: record("setEffort"),
    openRecent: record("openRecent"),
    deleteRecent: record("deleteRecent"),
    clearRecents: record("clearRecents"),
    narrationFocus: record("narrationFocus"),
    openLink: record("openLink"),
    next: record("next"),
    previous: record("previous"),
    cancel: record("cancel"),
    reset: record("reset"),
    mic: record("mic"),
    narrate: record("narrate")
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
        type: "setTarget",
        target: "PADE"
      })
    ).toEqual(['setTarget "PADE"']);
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
    ).toEqual(["setEffort undefined"]);
    expect(
      route({
        type: "setEffort",
        effort: "high"
      })
    ).toEqual(['setEffort "high"']);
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
});

describe("webview html", () => {
  it("allows scripts only by nonce or from the extension, and no network", () => {
    const policy = contentSecurityPolicy({
      cspSource: "vscode-resource:",
      nonce: "abc"
    });
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("script-src 'nonce-abc' vscode-resource:");
    expect(policy).toContain("connect-src 'none'");
    expect(policy).not.toContain("unsafe-eval");
  });

  it("builds a nonce of the right size from the alphabet", () => {
    expect(newNonce(() => 7)).toMatch(/^[A-Za-z0-9]{32}$/);
  });

  it("escapes the title and tags the script with the nonce", () => {
    const html = webviewHtml({
      nonce: "n1",
      cspSource: "x",
      scriptUri: "s.js",
      styleUri: "s.css",
      title: "<b>"
    });
    expect(html).toContain("<title>&lt;b&gt;</title>");
    expect(html).toContain('<script nonce="n1" src="s.js">');
  });
});
