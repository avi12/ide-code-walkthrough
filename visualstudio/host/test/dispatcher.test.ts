import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { getLocale, setLocale } from "@ide-code-walkthrough/shared/i18n";
import { fakeNarration, holdingBackend, registryFor } from "@ide-code-walkthrough/shared/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { Dispatcher } from "@/visualstudio/host/src/host/dispatcher.ts";
import { createSettingsFile } from "@/visualstudio/host/src/ports/settings-file.ts";
import { RpcChannel } from "@/visualstudio/host/src/rpc/rpc-channel.ts";

let folder = "";
let written: unknown[] = [];
let dispatcher: Dispatcher | undefined;
let channel: RpcChannel | undefined;
const exit = vi.fn();

/** Far from the ids of the host's own requests, which are written to the same place. */
const VOICES_REQUEST = 100;

function ignore() {
  return undefined;
}

function solution() {
  return join(folder, "solution").replaceAll("\\", "/");
}

function send(message: unknown) {
  channel?.receive(JSON.stringify(message));
}

/** The params of every notification the host sent by `method`, in order. */
function sent(method: string) {
  return written.filter(isRecord).flatMap(line => (line.method === method ? [line.params] : []));
}

function answers() {
  return new Map(written.filter(isRecord).map(line => [line.id, line]));
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "walkthrough-dispatcher-"));
  mkdirSync(join(solution(), "src"), { recursive: true });
  writeFileSync(join(solution(), "src", "app.ts"), "one\ntwo\nthree\n");
  written = [];
  exit.mockClear();
  channel = new RpcChannel({
    sink: {
      write(line) {
        const message: unknown = JSON.parse(line);
        written.push(message);
        // Visual Studio holds no secrets here: every secrets request is answered with null
        const isRequest = isRecord(message) && typeof message.id === "number" && typeof message.method === "string";
        if (isRequest) {
          queueMicrotask(() => {
            send({
              id: message.id,
              result: null
            });
          });
        }
      }
    },
    log: ignore
  });
  dispatcher = new Dispatcher({
    channel,
    locations: {
      settings: createSettingsFile({
        path: join(folder, "settings.json"),
        log: ignore
      }),
      stateFolder: join(folder, "state")
    },
    options: {
      registry: registryFor(holdingBackend()),
      narration: fakeNarration()
    },
    log: ignore,
    exit
  });
  channel.handleWith(dispatcher);
  send({
    method: "start",
    params: {
      root: solution(),
      version: "1.0.0"
    }
  });
});

afterEach(() => {
  dispatcher?.dispose();
  channel?.close();
  rmSync(folder, {
    recursive: true,
    force: true
  });
});

describe("Dispatcher", () => {
  it("builds a host on start and routes a page's ready to it", async () => {
    expect(dispatcher?.host).toBeDefined();
    send({
      method: "page/message",
      params: {
        page: "chat",
        message: {
          type: "ready"
        }
      }
    });
    await vi.waitFor(() => {
      expect(sent("page/post").some(params => isRecord(params) && params.page === "chat")).toBe(true);
    });
  });

  it("follows the UI language the extension reports on start", () => {
    setLocale("en");
    send({
      method: "start",
      params: {
        root: solution(),
        version: "1.0.0",
        locale: "he-IL"
      }
    });
    expect(getLocale()).toBe("he");
    setLocale("en");
  });

  it("drops a page message the page protocol does not know", () => {
    // What the start itself posted is not under test, only that these two add nothing
    const postedBefore = sent("page/post").length;
    send({
      method: "page/message",
      params: {
        page: "chat",
        message: {
          type: "noSuchThing"
        }
      }
    });
    send({
      method: "page/message",
      params: {
        page: "elsewhere",
        message: {
          type: "ready"
        }
      }
    });
    expect(sent("page/post")).toHaveLength(postedBefore);
  });

  it("asks about a selection, its file made root-relative", () => {
    send({
      method: "ask",
      params: {
        selection: {
          file: `${solution()}/src/app.ts`,
          startLine: 2,
          endLine: 5,
          isEndAtLineStart: true
        }
      }
    });
    expect(sent("window/show")).toEqual([
      {
        page: "chat",
        focusPrompt: true
      }
    ]);
    expect(sent("page/post")).toContainEqual({
      page: "chat",
      message: {
        type: "focusPrompt",
        data: {
          text: "How does this work? (src/app.ts, lines 3-5)"
        }
      }
    });
  });

  it("asks with an empty prompt when nothing is selected", () => {
    send({
      method: "ask",
      params: {
        selection: null
      }
    });
    expect(sent("page/post")).toContainEqual({
      page: "chat",
      message: {
        type: "focusPrompt",
        data: {
          text: null
        }
      }
    });
  });

  it("runs a command: Toggle Editor clears the lights and unchecks itself", async () => {
    send({
      method: "command",
      params: {
        name: "toggleEditor"
      }
    });
    await vi.waitFor(() => {
      expect(sent("context")).toContainEqual({
        canNext: false,
        canPrevious: false,
        isEditorShown: false
      });
    });
    expect(sent("editor/clear")).toContainEqual({});
    expect(sent("editor/show")).toEqual([]);
  });

  it("shows the step window for Show Step", () => {
    send({
      method: "command",
      params: {
        name: "showStep"
      }
    });
    expect(sent("window/show")).toEqual([
      {
        page: "step",
        focusPrompt: false
      }
    ]);
  });

  it("answers requests, and an unknown or malformed one with an error", async () => {
    send({
      id: 1,
      method: "apiProviders",
      params: {}
    });
    send({
      id: 2,
      method: "nope",
      params: {}
    });
    send({
      id: 3,
      method: "apiKey/set",
      params: {
        provider: "no-such-provider",
        key: "k"
      }
    });
    await vi.waitFor(() => {
      expect(answers().has(3)).toBe(true);
    });
    const providers = answers().get(1)?.result;
    expect(Array.isArray(providers) && providers.length > 0).toBe(true);
    expect(answers().get(2)?.error).toMatch(/Unknown method/);
    expect(answers().get(3)?.error).toMatch(/Invalid params/);
  });

  it("answers voices with the list of providers to pick from first", async () => {
    send({
      id: VOICES_REQUEST,
      method: "voices",
      params: {}
    });
    await vi.waitFor(() => {
      expect(answers().has(VOICES_REQUEST)).toBe(true);
    });
    expect(answers().get(VOICES_REQUEST)?.result).toMatchObject({
      isFilterable: false,
      options: [{ value: "microsoft" }, { value: "google" }, { value: "claude" }, { value: "chatgpt" }]
    });
  });

  it("disposes and exits on shutdown", () => {
    send({
      method: "shutdown",
      params: {}
    });
    expect(exit).toHaveBeenCalledOnce();
    expect(dispatcher?.host).toBeUndefined();
  });
});
