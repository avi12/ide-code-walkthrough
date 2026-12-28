import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { brand } from "@ide-code-walkthrough/shared";
import type { LineNumber, ProjectPath, Stale, TurnId, WalkthroughStep } from "@ide-code-walkthrough/shared";
import { createLocator, createRelianceTracking, createStaleWatcher } from "@ide-code-walkthrough/shared/reliance";
import { createSessionStore } from "@ide-code-walkthrough/shared/session";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { watchFile } from "@/jetbrains/src/reliance/file-watch.ts";
import { ideFileChanges } from "@/jetbrains/src/reliance/ide-reliance.ts";
import { diskFileHasher } from "@/shared/src/node/files/disk-file-hasher.ts";

const GONE = "src/node/gone.ts";
const KEPT = "src/kept.ts";
const WAIT = { timeout: 5_000 };

let root = "";

beforeEach(async () => {
  root = (await mkdtemp(join(tmpdir(), "reliance-"))).replaceAll("\\", "/");
  await mkdir(join(root, "src/node"), { recursive: true });
  await writeFile(join(root, GONE), "gone");
  await writeFile(join(root, KEPT), "kept");
});

afterEach(async () => {
  await rm(root, {
    recursive: true,
    force: true
  });
});

async function stepOn(file: string) {
  const hash = await diskFileHasher.hash(brand(`${root}/${file}`));
  return {
    file: brand<ProjectPath>(file),
    lines: {
      start: brand<LineNumber>(1),
      end: brand<LineNumber>(1)
    },
    title: file,
    explanation: file,
    mermaid: undefined,
    narration: file,
    area: undefined,
    focus: [],
    reliesOn:
      hash === undefined
        ? []
        : [
            {
              path: brand(file),
              hash
            }
          ]
  } satisfies WalkthroughStep;
}

/** A tracking whose watcher hears nothing, as after a missed event, showing the first of `steps`. */
function deafTracking(steps: readonly WalkthroughStep[]) {
  const store = createSessionStore({
    turnId: value => brand<TurnId>(value),
    newChatId: () => brand("chat")
  });
  const onStaleChange = vi.fn();
  const tracking = createRelianceTracking({
    root,
    ports: {
      references: {
        referencedFiles: async () => []
      },
      hasher: diskFileHasher,
      changes: {
        watch: () => ({ dispose() {} })
      }
    },
    store,
    onStaleChange
  });
  store.subscribe(snapshot => {
    tracking.track(snapshot);
  });
  const turn = store.addTurn({
    role: "agent",
    text: "answer",
    walkthrough: {
      title: "walkthrough",
      summary: "summary",
      steps: [...steps]
    }
  });
  function show(stepIndex: number) {
    store.update(snapshot => ({
      ...snapshot,
      cursor: {
        turn: turn.id,
        stepIndex
      }
    }));
  }

  return {
    tracking,
    onStaleChange,
    show
  };
}

describe("the real watcher chain", () => {
  it.each([
    ["the file", GONE],
    ["its folder", "src/node"]
  ])("reports a step stale when %s is deleted", async (_, deleted) => {
    const reports: (Stale | undefined)[] = [];
    const watcher = createStaleWatcher({
      hasher: diskFileHasher,
      locator: createLocator(root),
      changes: ideFileChanges({
        resolveReferences: async () => [],
        watchFile
      }),
      onStale: stale => reports.push(stale),
      delayMs: 50
    });
    await watcher.track([await stepOn(KEPT), await stepOn(GONE)]);
    // The observers start after their handles are found
    await new Promise<void>(resolve => setTimeout(resolve, 200));
    await rm(join(root, deleted), { recursive: true });

    await vi.waitFor(() => expect(reports.at(-1)?.stepIndex).toBe(1), WAIT);
    watcher.dispose();
  });
});

describe("showing a step whose file is gone", () => {
  it("finds it stale though no event was heard", async () => {
    const { tracking, show } = deafTracking([await stepOn(KEPT), await stepOn(GONE)]);
    show(0);
    await rm(join(root, GONE));
    show(1);

    await vi.waitFor(() => expect(tracking.staleFrom()?.step).toBe(1), WAIT);
    tracking.dispose();
  });

  it("reports again each time it is shown, so a failed regeneration is retried", async () => {
    const steps = [await stepOn(KEPT), await stepOn(GONE)];
    await rm(join(root, GONE));
    const { tracking, onStaleChange, show } = deafTracking(steps);
    show(1);
    await vi.waitFor(() => expect(tracking.staleFrom()?.step).toBe(1), WAIT);
    await new Promise<void>(resolve => setTimeout(resolve, 100));
    onStaleChange.mockClear();
    show(0);
    show(1);

    await vi.waitFor(() => expect(onStaleChange).toHaveBeenCalled(), WAIT);
    tracking.dispose();
  });

  it("flags nothing for an answer written when the file was already missing", async () => {
    await rm(join(root, GONE));
    const { tracking, show } = deafTracking([await stepOn(GONE)]);
    show(0);
    await new Promise<void>(resolve => setTimeout(resolve, 100));

    expect(tracking.staleFrom()).toBeUndefined();
    tracking.dispose();
  });
});
