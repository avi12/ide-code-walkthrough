import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { brand, contentHash, UNKNOWN_HASH } from "@/shared/src/index.ts";
import type {
  AgentBackend,
  AgentEvent,
  ChatId,
  LineNumber,
  ProjectPath,
  Stale,
  TurnId,
  Walkthrough,
  WalkthroughStep
} from "@/shared/src/index.ts";
import { createAgentConversation } from "@/shared/src/session/agent/agent-conversation.ts";
import { createSessionStore } from "@/shared/src/session/state/session-store.ts";
import { createWalkthroughSession } from "@/shared/src/session/walkthrough-session.ts";
import { readSettings } from "@/shared/src/settings/index.ts";

import { createLocator } from "./locator.ts";
import type { AbsolutePath, FileChanges, FileHasher, ReferenceFinder } from "./reliance-ports.ts";
import { createRelianceResolver, MAX_FILES } from "./reliance-resolver.ts";
import { createStaleWatcher } from "./stale-watcher.ts";

const ROOT = "/repo";
const ASKED_AT = 1_000;

function abs(path: string) {
  return brand<AbsolutePath>(path.startsWith("/") ? path : `${ROOT}/${path}`);
}

/** A project in memory: file contents, and the language server's answers. */
class FakeProject {
  readonly files = new Map<string, string>();
  readonly references = new Map<string, string[]>();
  /** When each file was written; one that is not here is older than any question. */
  readonly written = new Map<string, number>();
  readonly listeners = new Set<(file: AbsolutePath) => void>();
  hashCalls = 0;
  referenceCalls = 0;

  readonly finder: ReferenceFinder = {
    referencedFiles: file => {
      this.referenceCalls += 1;
      return Promise.resolve((this.references.get(file) ?? []).map(abs));
    }
  };

  readonly hasher: FileHasher = {
    hash: file => {
      this.hashCalls += 1;
      const text = this.files.get(file);
      return Promise.resolve(
        text === undefined ? undefined : contentHash(createHash("sha256").update(text).digest("hex"))
      );
    },
    modifiedAt: file => Promise.resolve(this.written.get(file) ?? 0)
  };

  readonly changes: FileChanges = {
    watch: ({ onChange }) => {
      this.listeners.add(onChange);
      return {
        dispose: () => {
          this.listeners.delete(onChange);
        }
      };
    }
  };

  write({ path, text }: { path: string; text: string }) {
    this.files.set(abs(path), text);
    for (const listener of this.listeners) {
      listener(abs(path));
    }
  }
}

function project() {
  const fake = new FakeProject();
  for (const name of ["x.js", "xx.js", "y.js", "node_modules/dep/index.js", "node_modules/dep/util.js"]) {
    fake.files.set(abs(name), `// ${name}`);
  }
  fake.references.set(abs("x.js"), ["xx.js"]);
  fake.references.set(abs("y.js"), ["node_modules/dep/index.js"]);
  fake.references.set(abs("node_modules/dep/index.js"), ["node_modules/dep/util.js"]);
  return fake;
}

function stepOf(file: string) {
  return {
    file: brand<ProjectPath>(file),
    lines: {
      start: brand<LineNumber>(1),
      end: brand<LineNumber>(2)
    },
    title: `Step ${file}`,
    explanation: "",
    mermaid: undefined,
    narration: "",
    area: undefined,
    focus: []
  } satisfies WalkthroughStep;
}

const locator = createLocator(ROOT);

function resolverOf(fake: FakeProject) {
  return createRelianceResolver({
    references: fake.finder,
    hasher: fake.hasher,
    locator
  });
}

function pathsOf(step: WalkthroughStep | undefined) {
  return step?.reliesOn?.map(reliance => reliance.path);
}

describe("the reliance resolver", () => {
  it("follows references transitively, library files included, as project-relative paths", async () => {
    const fake = project();
    const [x, y] = await resolverOf(fake).resolve({
      steps: [stepOf("x.js"), stepOf("y.js")],
      askedAt: ASKED_AT
    });
    expect(pathsOf(x)).toEqual(["x.js", "xx.js"]);
    expect(pathsOf(y)).toEqual(["y.js", "node_modules/dep/index.js", "node_modules/dep/util.js"]);
  });

  it("falls back to the own file when the language server says nothing", async () => {
    const fake = project();
    fake.references.clear();
    const [x] = await resolverOf(fake).resolve({
      steps: [stepOf("x.js")],
      askedAt: ASKED_AT
    });
    expect(pathsOf(x)).toEqual(["x.js"]);
  });

  it("tolerates a language server that throws", async () => {
    const fake = project();
    const [x] = await createRelianceResolver({
      references: {
        referencedFiles: () => Promise.reject(new Error("not ready"))
      },
      hasher: fake.hasher,
      locator
    }).resolve({
      steps: [stepOf("x.js")],
      askedAt: ASKED_AT
    });
    expect(pathsOf(x)).toEqual(["x.js"]);
  });

  it("counts a file as changed when it was written after the agent was asked", async () => {
    const fake = project();
    fake.written.set(abs("xx.js"), ASKED_AT + 1);
    const [x] = await resolverOf(fake).resolve({
      steps: [stepOf("x.js")],
      askedAt: ASKED_AT
    });
    expect(x?.reliesOn?.map(({ hash }) => hash === UNKNOWN_HASH)).toEqual([false, true]);
  });

  it("stops at depth three", async () => {
    const fake = project();
    for (const [from, to] of [
      ["a0", "a1"],
      ["a1", "a2"],
      ["a2", "a3"],
      ["a3", "a4"]
    ] as const) {
      fake.files.set(abs(from), from);
      fake.files.set(abs(to), to);
      fake.references.set(abs(from), [to]);
    }
    const [step] = await resolverOf(fake).resolve({
      steps: [stepOf("a0")],
      askedAt: ASKED_AT
    });
    expect(pathsOf(step)).toEqual(["a0", "a1", "a2", "a3"]);
  });

  it("caps the files of a step", async () => {
    const fake = project();
    const many = Array.from({ length: MAX_FILES + 20 }, (_, index) => `lib/f${String(index).padStart(3, "0")}.js`);
    for (const name of many) {
      fake.files.set(abs(name), name);
    }
    fake.references.set(abs("x.js"), many);
    const [step] = await resolverOf(fake).resolve({
      steps: [stepOf("x.js")],
      askedAt: ASKED_AT
    });
    expect(step?.reliesOn).toHaveLength(MAX_FILES);
  });

  it("resolves and hashes a shared file once for all steps", async () => {
    const fake = project();
    await resolverOf(fake).resolve({
      steps: [stepOf("x.js"), stepOf("x.js")],
      askedAt: ASKED_AT
    });
    expect(fake.referenceCalls).toBe(2);
    expect(fake.hashCalls).toBe(2);
  });

  it("skips a referenced file that cannot be hashed", async () => {
    const fake = project();
    fake.files.delete(abs("xx.js"));
    const [x] = await resolverOf(fake).resolve({
      steps: [stepOf("x.js")],
      askedAt: ASKED_AT
    });
    expect(pathsOf(x)).toEqual(["x.js"]);
  });
});

async function watching(fake: FakeProject) {
  const reports: (Stale | undefined)[] = [];
  const watcher = createStaleWatcher({
    hasher: fake.hasher,
    locator,
    changes: fake.changes,
    onStale: stale => reports.push(stale)
  });
  const steps = await resolverOf(fake).resolve({
    steps: [stepOf("w.js"), stepOf("x.js"), stepOf("y.js")],
    askedAt: ASKED_AT
  });
  await watcher.track(steps);
  return {
    watcher,
    reports,
    steps,
    last: () => reports.at(-1)
  };
}

function withW(fake: FakeProject) {
  fake.files.set(abs("w.js"), "// w");
  return fake;
}

describe("StaleWatcher", () => {
  it("reports nothing when nothing changed", async () => {
    const { last } = await watching(withW(project()));
    expect(last()).toBeUndefined();
  });

  it("offers step 3 when y.js changed", async () => {
    const fake = withW(project());
    const { watcher, last } = await watching(fake);
    fake.write({
      path: "y.js",
      text: "// changed"
    });
    await watcher.flush();
    expect(last()?.stepIndex).toBe(2);
    expect(last()?.changed).toEqual(["y.js"]);
  });

  it("offers step 2 when xx.js, imported by x.js, changed", async () => {
    const fake = withW(project());
    const { watcher, last } = await watching(fake);
    fake.write({
      path: "xx.js",
      text: "// changed"
    });
    await watcher.flush();
    expect(last()?.stepIndex).toBe(1);
  });

  it("offers step 3 when a library file y.js reaches changed", async () => {
    const fake = withW(project());
    const { watcher, last } = await watching(fake);
    fake.write({
      path: "node_modules/dep/util.js",
      text: "// changed"
    });
    await watcher.flush();
    expect(last()?.stepIndex).toBe(2);
  });

  it("treats a deleted file as changed", async () => {
    const fake = withW(project());
    const { watcher, last } = await watching(fake);
    fake.files.delete(abs("xx.js"));
    for (const listener of fake.listeners) {
      listener(abs("xx.js"));
    }
    await watcher.flush();
    expect(last()?.stepIndex).toBe(1);
  });

  it("says a step's own file is gone only until it is back", async () => {
    const fake = withW(project());
    const { watcher } = await watching(fake);
    expect(watcher.gone()).toBeUndefined();
    fake.files.delete(abs("x.js"));
    for (const listener of fake.listeners) {
      listener(abs("x.js"));
    }
    await watcher.flush();
    expect(watcher.gone()?.stepIndex).toBe(1);
    fake.write({
      path: "x.js",
      text: "// x.js"
    });
    await watcher.flush();
    expect(watcher.gone()).toBeUndefined();
  });

  it("flags nothing for a save that leaves the bytes alone, and rehashes only that file", async () => {
    const fake = withW(project());
    const { watcher, last } = await watching(fake);
    const before = fake.hashCalls;
    fake.write({
      path: "y.js",
      text: "// y.js"
    });
    await watcher.flush();
    expect(last()).toBeUndefined();
    expect(fake.hashCalls - before).toBe(1);
  });

  it("ignores a file no step relies on", async () => {
    const fake = withW(project());
    const { watcher, reports } = await watching(fake);
    const before = reports.length;
    fake.write({
      path: "other.js",
      text: "// other"
    });
    await watcher.flush();
    expect(fake.hashCalls).toBeGreaterThan(0);
    expect(reports.length - before).toBe(1);
    expect(reports.at(-1)).toBeUndefined();
  });
});

describe("reload", () => {
  const ids = {
    turnId: (value: number) => brand<TurnId>(value),
    newChatId: () => brand<ChatId>("chat-1")
  };

  it("replaces the steps from the changed one in the same turn and keeps the cursor there", async () => {
    const original: Walkthrough = {
      title: "t",
      summary: "s",
      steps: [stepOf("w.js"), stepOf("x.js"), stepOf("y.js")]
    };
    const rewritten: Walkthrough = {
      title: "t2",
      summary: "s2",
      steps: [stepOf("x2.js"), stepOf("y2.js")]
    };
    const prompts: string[] = [];
    const backend: AgentBackend = {
      agent: "claude",
      start({ request, onEvent }: { request: { prompt: string }; onEvent: (event: AgentEvent) => void }) {
        prompts.push(request.prompt);
        onEvent({
          type: "finished",
          text: "reload",
          sessionId: undefined
        });
        return { cancel: () => undefined };
      }
    };
    const store = createSessionStore(ids);
    const answered: number[] = [];
    const conversation = createAgentConversation({
      store,
      projectRoot: ROOT,
      directory: {
        resolve: () => Promise.resolve(backend),
        offered: () => Promise.resolve(["claude"])
      },
      parser: {
        parse: text => ({
          prose: text,
          walkthrough: text === "reload" ? rewritten : undefined
        })
      },
      settings: () => readSettings({ get: () => undefined }),
      onAnswered: ({ snapshot }) => answered.push(snapshot.turns.length)
    });
    const session = createWalkthroughSession({
      store,
      conversation,
      prompts: {
        question: text => text,
        followUp: ({ text }) => text,
        stepQuestion: ({ text }) => `S:${text}`,
        reload: ({ fromIndex, changed }) => `reload from ${fromIndex}: ${changed.join(",")}`
      },
      history: {
        find: () => undefined
      },
      chooseAgent: () => Promise.resolve()
    });
    const turn = store.addTurn({
      role: "agent",
      text: "answer",
      walkthrough: original
    });
    await session.reload({
      cursor: {
        turn: turn.id,
        stepIndex: 1
      },
      changed: [locator.relied(abs("xx.js"))]
    });

    expect(prompts).toEqual(["reload from 1: xx.js"]);
    expect(store.current.turns).toHaveLength(1);
    expect(store.current.turns[0]?.walkthrough?.steps.map(step => step.file)).toEqual(["w.js", "x2.js", "y2.js"]);
    expect(store.current.cursor).toEqual({
      turn: turn.id,
      stepIndex: 1
    });
    expect(answered).toEqual([1]);
  });
});
