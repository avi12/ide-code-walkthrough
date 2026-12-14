import { translate } from "@ide-code-walkthrough/shared/i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { asExtensionContext, attachChat, fakeNarration, holdingBackend, registryFor } from "@/vscode/test/support.ts";
import { fake, FakeContext, fieldOf } from "@/vscode/test/vscode-mock.ts";
import { createWalkthroughHost } from "@/vscode/utils/host/walkthrough-host.ts";

/** A host with what it sends its surfaces recorded. */
function hosted() {
  const host = createWalkthroughHost({
    context: asExtensionContext(new FakeContext()),
    options: {
      registry: registryFor(holdingBackend()),
      narration: fakeNarration()
    }
  });
  const page = attachChat();
  return {
    host,
    page
  };
}
function stateMessages(page: ReturnType<typeof attachChat>) {
  return page.postedOfType("state").map(message => {
    const data = fieldOf({
      item: message,
      key: "data"
    });
    return isRecord(data) ? data : {};
  });
}
beforeEach(() => {
  fake.reset();
});

const speech = vi.hoisted(() => {
  const written: string[] = [];
  return { written };
});

// The real engine would record the microphone of whoever's machine runs the tests
// As on Linux, where our speech engine does the voice typing; the real thing would open the system's on this screen
vi.mock("@/shared/src/node/speech/system-dictation.ts", async importOriginal => ({
  ...(await importOriginal<object>()),
  systemDictation: () => undefined
}));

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
    const { page } = hosted();
    page.receive({ type: "ready" });
    await vi.waitFor(() => expect(stateMessages(page).length).toBeGreaterThan(0));
    expect(stateMessages(page).at(-1)).toMatchObject({
      turns: [],
      isBusy: false,
      isMicEnabled: true,
      stepCount: 0
    });
    const before = stateMessages(page).length;
    fake.setConfig({
      key: "micMode",
      value: "off"
    });
    expect(stateMessages(page).length).toBeGreaterThan(before);
    expect(stateMessages(page).at(-1)?.["isMicEnabled"]).toBe(false);
  });

  it("drops invalid and unknown page messages without acting or answering", () => {
    const { page } = hosted();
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
    expect(fake.panels).toEqual([]);
  });

  it("opens a diagram as text beside the editor, with a warning, when the renderer cannot draw it", async () => {
    const { page } = hosted();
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
    const { page } = hosted();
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
    const { page } = hosted();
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
    const { page } = hosted();
    page.receive({ type: "mic" });
    await vi.waitFor(() => expect(speech.written.map(line => JSON.parse(line))).toEqual([{ type: "start" }]));
    await vi.waitFor(() => expect(page.postedOfType("voiceTyping")).toHaveLength(1));
  });
});
