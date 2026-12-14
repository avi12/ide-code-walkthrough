import type { ProjectPath } from "@ide-code-walkthrough/shared";
import { absolutePath } from "@ide-code-walkthrough/shared/reliance";
import { describe, expect, it, vi } from "vitest";

import { configPorts } from "@/jetbrains/src/config/config-ports.ts";
import { linesOf, projectLineReader } from "@/jetbrains/src/files/line-reader.ts";
import { createChatPort, createStepPort } from "@/jetbrains/src/host/surface-ports.ts";
import { lineCountOf } from "@/jetbrains/src/ide/editor-port.ts";
import { memento } from "@/jetbrains/src/ide/memento.ts";
import { secretVault } from "@/jetbrains/src/ide/secret-vault.ts";
import { relativeTo, selectionPrefill } from "@/jetbrains/src/ide/selection-lines.ts";
import { ideFileChanges, ideReferences } from "@/jetbrains/src/reliance/ide-reliance.ts";
import { APP_TEXT } from "@/jetbrains/test/fakes.ts";
import { brand } from "@/shared/src/brand.ts";

describe("config ports", () => {
  it("read a key from the one document and write by merging into it", async () => {
    let document: { readonly values: Readonly<Record<string, unknown>> } = {
      values: {
        agent: "claude"
      }
    };
    const { reader, writer } = configPorts({
      get: () => document,
      set(change) {
        document = change;
      }
    });
    expect(reader.get("agent")).toBe("claude");
    await writer.update("narration.enabled", false);
    expect(document.values).toEqual({
      agent: "claude",
      "narration.enabled": false
    });
  });
});

describe("memento", () => {
  it("round-trips JSON and reads garbage as nothing", async () => {
    const entries = new Map<string, string>([["broken", "{nope"]]);
    const store = memento({
      getItem: key => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value)
    });
    await store.update("recents", [{ id: 1 }]);
    expect(store.get("recents")).toEqual([{ id: 1 }]);
    expect(store.get("broken")).toBeUndefined();
    expect(store.get("missing")).toBeUndefined();
  });
});

vi.mock("intellij-svelte/web-apis", () => ({ PasswordCredential: class {} }));

describe("secret vault", () => {
  it("turns the store's null into undefined", async () => {
    const vault = secretVault({
      get: ({ id }) => Promise.resolve(id === "known" ? { password: "secret" } : null),
      store: () => Promise.resolve(),
      delete: () => Promise.resolve()
    });
    expect(await vault.get("known")).toBe("secret");
    expect(await vault.get("other")).toBeUndefined();
  });
});

describe("selectionPrefill", () => {
  const text = "one\ntwo\nthree\nfour";

  it("asks about the selected lines of a project file", () => {
    expect(
      selectionPrefill({
        root: "C:/work",
        editor: {
          path: "C:\\work\\src\\a.ts",
          text,
          selectionStart: 4,
          selectionEnd: 9
        }
      })
    ).toBe("How does this work? (src/a.ts, lines 2-3)");
  });

  it("leaves out the line a whole-line selection ends at the start of", () => {
    expect(
      selectionPrefill({
        root: "C:/work",
        editor: {
          path: "C:/work/a.ts",
          text,
          selectionStart: 0,
          selectionEnd: 8
        }
      })
    ).toBe("How does this work? (a.ts, lines 1-2)");
  });

  it("is null with nothing selected or no editor", () => {
    expect(
      selectionPrefill({
        root: undefined,
        editor: null
      })
    ).toBeNull();
    expect(
      selectionPrefill({
        root: undefined,
        editor: {
          path: "a.ts",
          text,
          selectionStart: 2,
          selectionEnd: 2
        }
      })
    ).toBeNull();
  });

  it("keeps a path outside the project whole", () => {
    expect(
      relativeTo({
        root: "/work",
        path: "/other/a.ts"
      })
    ).toBe("/other/a.ts");
  });
});

describe("reliance over the IDE's workspace calls", () => {
  function idle() {
    return () => undefined;
  }

  it("lists the referenced files once, without the file itself, and nothing when the IDE fails", async () => {
    const finder = ideReferences({
      resolveReferences: () => Promise.resolve(["C:\\w\\b.ts", "C:/w/b.ts", "C:/w/a.ts"]),
      watchFile: idle
    });
    expect(await finder.referencedFiles(absolutePath("C:/w/a.ts"))).toEqual(["C:/w/b.ts"]);
    const failing = ideReferences({
      resolveReferences: () => Promise.reject(new Error("indexing")),
      watchFile: idle
    });
    expect(await failing.referencedFiles(absolutePath("C:/w/a.ts"))).toEqual([]);
  });

  it("watches each file by itself, reports the one that changed and stops all of them on dispose", () => {
    const listeners = new Map<string, () => void>();
    const changes = ideFileChanges({
      resolveReferences: () => Promise.resolve([]),
      watchFile({ path, onChange }) {
        listeners.set(path, onChange);
        return () => listeners.delete(path);
      }
    });
    const heard: string[] = [];
    const watch = changes.watch({
      files: [absolutePath("C:/w/a.ts"), absolutePath("C:/w/b.ts")],
      onChange: file => heard.push(file)
    });
    listeners.get("C:/w/a.ts")?.();
    expect(heard).toEqual(["C:/w/a.ts"]);
    watch.dispose();
    expect(listeners.size).toBe(0);
  });
});

describe("projectLineReader", () => {
  const file = brand<ProjectPath>("src/app.ts");

  it("reads the lines the IDE holds, unsaved edits included", async () => {
    const read = projectLineReader({
      root: "/work",
      readDocument: () => Promise.resolve({ text: APP_TEXT })
    });
    expect((await read(file))?.length).toBe(20);
    expect(linesOf("a\r\nb\rc\nd")).toEqual(["a", "b", "c", "d"]);
  });

  it("is undefined without a project or a readable file", async () => {
    const none = projectLineReader({
      root: undefined,
      readDocument: () => Promise.resolve(null)
    });
    expect(await none(file)).toBeUndefined();
    const missing = projectLineReader({
      root: "/definitely/not/here",
      readDocument: () => Promise.resolve(null)
    });
    expect(await missing(file)).toBeUndefined();
  });
});

describe("the host's ports to the chat and the step card", () => {
  it("delivers each update to the attached chat, drops with none, and detaches only its own view", () => {
    const port = createChatPort();
    const first: string[] = [];
    const second: string[] = [];
    function view(heard: string[]) {
      return {
        showState: () => heard.push("state"),
        showAnswerNarration: () => heard.push("answerNarration"),
        showAnswerNarrationFailed: () => heard.push("answerNarrationFailed"),
        focusPrompt: () => heard.push("focusPrompt"),
        insertPrompt: () => heard.push("insertPrompt"),
        showVoiceTyping: () => heard.push("voiceTyping")
      };
    }
    port.focusPrompt({ text: null });
    const detachFirst = port.attach(view(first));
    port.focusPrompt({ text: null });
    expect(first).toEqual(["focusPrompt"]);
    port.attach(view(second));
    detachFirst();
    port.focusPrompt({ text: "again" });
    expect(second).toEqual(["focusPrompt"]);
    expect(first).toHaveLength(1);
  });

  it("delivers the step card its updates, and detaches only its own view", () => {
    const port = createStepPort();
    const heard: string[] = [];
    const detach = port.attach({
      showStep: () => heard.push("step"),
      showNarration: () => heard.push("narration"),
      showNarrationFailed: () => heard.push("narrationFailed"),
      focusReply: () => heard.push("focusReply")
    });
    port.focusReply();
    detach();
    port.focusReply();
    expect(heard).toEqual(["focusReply"]);
  });
});

describe("lineCountOf", () => {
  it("does not count the empty line after a final line break", () => {
    expect(lineCountOf("a\nb\n")).toBe(2);
    expect(lineCountOf("a\r\nb\r\n")).toBe(2);
    expect(lineCountOf("a\nb")).toBe(2);
    expect(lineCountOf("")).toBe(1);
  });
});
