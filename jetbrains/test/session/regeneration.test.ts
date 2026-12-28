// The steps rewriting themselves when their code changes, through a whole host over a project in memory.
import { createHash } from "node:crypto";

import { contentHash } from "@ide-code-walkthrough/shared";
import type { AgentBackend } from "@ide-code-walkthrough/shared";
import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import { absolutePath, DEBOUNCE_MS, SETTLE_MS } from "@ide-code-walkthrough/shared/reliance";
import type { AbsolutePath, ReliancePorts } from "@ide-code-walkthrough/shared/reliance";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakePorts } from "@/jetbrains/test/fakes.ts";
import { CONFIG_KEYS } from "@/shared/src/settings/settings-model.ts";

const ROOT = "/work";
const FIRST = "src/a.ts";
const SECOND = "src/b.ts";
const THIRD = "src/c.ts";
/** Past the wait for more edits and the wait for the code to settle */
const REWRITE_DUE_MS = DEBOUNCE_MS + SETTLE_MS + 1_000;
const MOMENT_MS = 100;

/** Files in memory with the time each was written, as a disk keeps them. */
function memoryProject() {
  const files = new Map<
    AbsolutePath,
    {
      text: string;
      writtenAt: number;
    }
  >();
  const listeners = new Set<(file: AbsolutePath) => void>();
  return {
    write({ file, text }: { file: string; text: string }) {
      const path = absolutePath(`${ROOT}/${file}`);
      files.set(path, {
        text,
        writtenAt: Date.now()
      });
      for (const listener of listeners) {
        listener(path);
      }
    },
    reliance: {
      references: {
        referencedFiles: () => Promise.resolve([])
      },
      hasher: {
        hash(file) {
          const text = files.get(file)?.text;
          return Promise.resolve(
            text === undefined ? undefined : contentHash(createHash("sha256").update(text).digest("hex"))
          );
        },
        modifiedAt: file => Promise.resolve(files.get(file)?.writtenAt)
      },
      changes: {
        watch({ onChange }) {
          listeners.add(onChange);
          return {
            dispose() {
              listeners.delete(onChange);
            }
          };
        }
      }
    } satisfies ReliancePorts
  };
}

/** An agent that answers only when the test says so. */
function promptedBackend() {
  const runs: {
    prompt: string;
    isCancelled: boolean;
    answer: (text: string) => void;
  }[] = [];
  const backend = {
    agent: "ollama",
    start({ request, onEvent }) {
      const run = {
        prompt: request.prompt,
        isCancelled: false,
        answer(text: string) {
          onEvent({
            type: "finished",
            text,
            sessionId: undefined
          });
        }
      };
      runs.push(run);
      return {
        cancel() {
          run.isCancelled = true;
        }
      };
    }
  } satisfies AgentBackend;
  return {
    backend,
    runs
  };
}

function walkthroughAnswer({ files, title }: { files: readonly string[]; title: string }) {
  const steps = files.map(file => ({
    file,
    startLine: 1,
    endLine: 1,
    title: `${title} ${file}`,
    explanation: title,
    narration: title
  }));
  return `Here.\n\n\`\`\`walkthrough\n${JSON.stringify({
    title,
    summary: title,
    steps
  })}\n\`\`\`\n`;
}

function startHost() {
  const { backend, runs } = promptedBackend();
  const project = memoryProject();
  for (const file of [FIRST, SECOND, THIRD]) {
    project.write({
      file,
      text: file
    });
  }
  const { ports } = fakePorts({
    backend,
    values: {
      agent: "ollama",
      [CONFIG_KEYS.AUTO_REGENERATE]: true
    }
  });
  const host = createCoreHost({
    ports: {
      ...ports,
      reliance: project.reliance
    }
  });

  async function ask(text: string) {
    await vi.advanceTimersByTimeAsync(MOMENT_MS);
    host.handle({
      type: "ask",
      text
    });
    await vi.advanceTimersByTimeAsync(MOMENT_MS);
  }

  async function answer(options: Parameters<typeof walkthroughAnswer>[0]) {
    runs.at(-1)?.answer(walkthroughAnswer(options));
    await vi.advanceTimersByTimeAsync(MOMENT_MS);
  }

  async function edit({ file, text }: { file: string; text: string }) {
    project.write({
      file,
      text
    });
    await vi.advanceTimersByTimeAsync(REWRITE_DUE_MS);
  }

  function lastSteps() {
    return host.session.current.turns.findLast(turn => turn.walkthrough)?.walkthrough?.steps ?? [];
  }

  return {
    host,
    runs,
    ask,
    answer,
    edit,
    lastSteps
  };
}

describe("steps that rewrite themselves when their code changes", () => {
  let run: ReturnType<typeof startHost>;

  beforeEach(async () => {
    vi.useFakeTimers();
    run = startHost();
    await run.ask("How does it work?");
  });

  afterEach(() => {
    run.host.dispose();
    vi.useRealTimers();
  });

  async function answerFirst() {
    await run.answer({
      files: [FIRST, SECOND, THIRD],
      title: "old"
    });
  }

  it("leaves an answer alone while its code stays the same", async () => {
    await answerFirst();
    await vi.advanceTimersByTimeAsync(REWRITE_DUE_MS);
    expect(run.runs).toHaveLength(1);
  });

  it("rewrites from the changed step on and keeps the ones before it", async () => {
    await answerFirst();
    await run.edit({
      file: SECOND,
      text: "edited"
    });
    expect(run.runs).toHaveLength(2);
    await run.answer({
      files: [SECOND, THIRD],
      title: "new"
    });
    expect(run.lastSteps().map(step => step.title)).toEqual([`old ${FIRST}`, `new ${SECOND}`, `new ${THIRD}`]);
    await vi.advanceTimersByTimeAsync(REWRITE_DUE_MS);
    expect(run.runs).toHaveLength(2);
  });

  it("rewrites a step whose code changed while the first answer was being written", async () => {
    await run.edit({
      file: SECOND,
      text: "edited after the agent read it"
    });
    await answerFirst();
    await vi.advanceTimersByTimeAsync(REWRITE_DUE_MS);
    expect(run.runs).toHaveLength(2);
    expect(run.runs[1]?.prompt).toContain(`- \`${SECOND}\``);
  });

  it("rewrites once more when the code changed again during a rewrite, and then rests", async () => {
    await answerFirst();
    await run.edit({
      file: SECOND,
      text: "edited"
    });
    await run.edit({
      file: SECOND,
      text: "edited again after the agent read it"
    });
    await run.answer({
      files: [SECOND, THIRD],
      title: "new"
    });
    await vi.advanceTimersByTimeAsync(REWRITE_DUE_MS);
    expect(run.runs).toHaveLength(3);
    await run.answer({
      files: [SECOND, THIRD],
      title: "newest"
    });
    await vi.advanceTimersByTimeAsync(REWRITE_DUE_MS);
    expect(run.runs).toHaveLength(3);
  });

  it("stops a rewrite whose edit was undone", async () => {
    await answerFirst();
    await run.edit({
      file: SECOND,
      text: "edited"
    });
    await run.edit({
      file: SECOND,
      text: SECOND
    });
    expect(run.runs[1]?.isCancelled).toBe(true);
    expect(run.runs).toHaveLength(2);
  });

  it("follows the next answer's code too after a rewrite was stopped by hand", async () => {
    await answerFirst();
    await run.edit({
      file: SECOND,
      text: "edited"
    });
    run.host.session.cancel();
    await run.ask("And the other part?");
    await run.answer({
      files: [FIRST],
      title: "other"
    });
    await run.edit({
      file: FIRST,
      text: "edited"
    });
    expect(run.runs).toHaveLength(4);
    expect(run.runs[3]?.prompt).toContain(`- \`${FIRST}\``);
  });
});
