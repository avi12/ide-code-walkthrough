// The pages' real components, as an edit under the development server makes them anew: in a page that goes on, so what
// it had is still there. They are drawn by Svelte's own server renderer, which needs no browser.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";
import type { ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { chatView, stepMessage } from "@/vscode/webview/harness/fixtures.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const START_MS = 60_000;

/** A field's caret, when nothing says otherwise. */
const CARET = {
  selectionStart: 4,
  selectionEnd: 7
};

/** What `keepTyping` uses of a text field. */
class FakeField extends EventTarget {
  isConnected = true;
  isFocused = false;
  selectionStart = 0;
  selectionEnd = 0;

  focus() {
    this.isFocused = true;
    this.dispatchEvent(new Event("focus"));
  }

  setSelectionRange(...[start, end]: [start: number, end: number]) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }

  leavePage() {
    // As Chromium does: the keyboard is lost before the field is out
    this.dispatchEvent(new Event("blur"));
    this.isConnected = false;
  }
}

let server: ViteDevServer;
const cacheDir = mkdtempSync(path.join(tmpdir(), "walkthrough-pages-"));

beforeAll(async () => {
  const optimizeDeps = {
    noDiscovery: true,
    include: []
  };
  server = await createServer({
    root: ROOT,
    configFile: path.join(ROOT, "webview/vite.config.ts"),
    cacheDir,
    appType: "custom",
    logLevel: "error",
    server: {
      middlewareMode: true,
      ws: false,
      watch: null
    },
    optimizeDeps,
    ssr: {
      optimizeDeps
    }
  });
}, START_MS);

afterAll(async () => {
  await server.close();
  rmSync(cacheDir, {
    recursive: true,
    force: true
  });
});

async function draw(component: string) {
  const { render } = await server.ssrLoadModule("svelte/server");
  const { default: page } = await server.ssrLoadModule(component);
  return String(render(page).body);
}

function kept() {
  return server.ssrLoadModule("/webview/kept.ts");
}

describe("a page whose component an edit made anew", () => {
  it(
    "shows the chat and the question being typed at once",
    async () => {
      const { keptChat } = await kept();
      Object.assign(keptChat(), {
        view: chatView,
        prompt: "half a question"
      });

      const body = await draw("/webview/chat/App.svelte");

      expect(body).toContain("How does the chat talk to the extension host?");
      expect(body).toContain("half a question");
    },
    START_MS
  );

  it(
    "shows the step at once",
    async () => {
      const { keptStep } = await kept();
      const step = stepMessage.type === "step" ? stepMessage.data : undefined;
      keptStep().view = step;

      expect(await draw("/webview/step/App.svelte")).toContain(step?.title);
    },
    START_MS
  );

  it("hands the keyboard and the caret on to the field made anew", async () => {
    const { keepTyping } = await kept();
    const last = new FakeField();
    const stop = keepTyping({
      key: "typed",
      field: last
    });
    last.focus();
    last.setSelectionRange(CARET.selectionStart, CARET.selectionEnd);

    last.leavePage();
    stop();
    const next = new FakeField();
    keepTyping({
      key: "typed",
      field: next
    });
    await Promise.resolve();

    expect(next).toMatchObject({
      ...CARET,
      isFocused: true
    });
  });

  it("leaves the keyboard where the user took it", async () => {
    const { keepTyping } = await kept();
    const last = new FakeField();
    keepTyping({
      key: "left",
      field: last
    });
    last.focus();
    last.dispatchEvent(new Event("blur"));
    await Promise.resolve();

    last.leavePage();
    const next = new FakeField();
    keepTyping({
      key: "left",
      field: next
    });
    await Promise.resolve();

    expect(next.isFocused).toBe(false);
  });

  it("stays as far scrolled as it was", async () => {
    const { keptScroll } = await kept();
    const last = Object.assign(new EventTarget(), { scrollTop: 0 });
    keptScroll("list")(last);
    last.scrollTop = -120;
    last.dispatchEvent(new Event("scroll"));

    const next = Object.assign(new EventTarget(), { scrollTop: 0 });
    keptScroll("list")(next);

    expect(next.scrollTop).toBe(-120);
  });

  // The development server runs the module that mounts anew: a helper that did would leave the page empty
  it.each(["chat", "step"])("is mounted by the entry of the %s page itself", page => {
    const entry = readFileSync(path.join(ROOT, "webview", page, "main.ts"), "utf8");

    expect(entry).toMatch(/import \{ mount \} from "svelte";[\s\S]*\nmount\(App/u);
  });
});
