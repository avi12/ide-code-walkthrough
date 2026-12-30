import { translate } from "@ide-code-walkthrough/shared/i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { asExtensionContext, attachChat, fakeNarration, holdingBackend, registryFor } from "@/vscode/test/support.ts";
import { fake, FakeContext } from "@/vscode/test/vscode-mock.ts";
import { createWalkthroughHost } from "@/vscode/utils/host/walkthrough-host.ts";

/** The chat page of a new host, with what the host sends its surfaces recorded. */
function hostedPage() {
  createWalkthroughHost({
    context: asExtensionContext(new FakeContext()),
    options: {
      registry: registryFor(holdingBackend()),
      narration: fakeNarration()
    }
  });
  return attachChat();
}

beforeEach(() => {
  fake.reset();
});

const speech = vi.hoisted(() => ({ written: new Array<string>() }));

// As on Linux, where our speech engine does the voice typing; the real thing would open the system's on this screen
vi.mock("@/shared/src/node/speech/system-dictation.ts", async importOriginal => ({
  ...(await importOriginal<object>()),
  systemDictation: () => undefined
}));

// The real engine would record the microphone of whoever's machine runs the tests
vi.mock("@/shared/src/node/speech/speech-process.ts", async importOriginal => ({
  ...(await importOriginal<object>()),
  spawnSpeechProcess: () => ({
    writeLine(line: string) {
      speech.written.push(line);
    },
    close() {},
    onLine() {},
    onExit() {}
  })
}));

describe("the chat's messages", () => {
  it("publishes the state on ready, and the state follows a changed setting", async () => {
    const page = hostedPage();
    page.receive({ type: "ready" });
    await vi.waitFor(() => expect(page.dataOfType("state").length).toBeGreaterThan(0));
    expect(page.dataOfType("state").at(-1)).toMatchObject({
      turns: [],
      isBusy: false,
      isMicEnabled: true,
      stepCount: 0
    });
    const before = page.dataOfType("state").length;
    fake.setConfig({
      key: "micMode",
      value: "off"
    });
    expect(page.dataOfType("state").length).toBeGreaterThan(before);
    expect(page.dataOfType("state").at(-1)?.["isMicEnabled"]).toBe(false);
  });

  it("drops invalid and unknown page messages without acting or answering", () => {
    const page = hostedPage();
    const before = page.posted.length;
    for (const bad of [
      { type: "launchMissiles" },
      { type: "ask" },
      {
        type: "goTo",
        turn: 1,
        stepIndex: -1
      },
      "ask",
      null,
      42,
      { type: "openLink" }
    ]) {
      page.receive(bad);
    }
    expect(page.posted).toHaveLength(before);
    expect(fake.externalOpened).toEqual([]);
  });

  it("opens a diagram as text beside the editor, with a warning, when the renderer cannot draw it", async () => {
    const page = hostedPage();
    page.receive({
      type: "openDiagram",
      source: "gantt\n  title Plan"
    });
    await vi.waitFor(() => expect(fake.recorded.opened).toHaveLength(1));
    expect(fake.recorded.warnings).toEqual([translate("diagram_failed")]);
    const document = fake.editors.at(-1)?.document;
    expect(document?.lineCount).toBe(2);
    expect(document?.lineAt(1).text).toBe("  title Plan");
  });

  it("opens web links the page asks for, and nothing else", () => {
    const page = hostedPage();
    page.receive({
      type: "openLink",
      url: "https://example.com/docs"
    });
    page.receive({
      type: "openLink",
      url: "javascript:alert(1)"
    });
    page.receive({
      type: "openLink",
      url: "file:///etc/passwd"
    });
    expect(fake.externalOpened).toEqual(["https://example.com/docs"]);
  });

  it("stores the model and the effort the page picks, per agent", async () => {
    const page = hostedPage();
    page.receive({
      type: "setModel",
      agent: "claude",
      model: "sonnet"
    });
    await vi.waitFor(() => expect(fake.config.get("models")).toEqual({ claude: "sonnet" }));
    expect(fake.config.get("agent")).toBe("claude");
    page.receive({
      type: "setModel",
      agent: "auto",
      model: ""
    });
    await vi.waitFor(() => expect(fake.config.get("agent")).toBe("auto"));
  });

  it("starts voice typing when the mic button is pressed, and shows the button listening", async () => {
    const page = hostedPage();
    page.receive({ type: "mic" });
    await vi.waitFor(() => expect(speech.written.map(line => JSON.parse(line))).toEqual([{ type: "start" }]));
    await vi.waitFor(() => expect(page.postedOfType("voiceTyping")).toHaveLength(1));
  });
});
