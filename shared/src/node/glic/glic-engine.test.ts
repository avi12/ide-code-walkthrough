import { afterEach, describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type {
  ChatTurn,
  LineNumber,
  ProjectPath,
  TurnId,
  VoiceName,
  Walkthrough,
  WalkthroughStep
} from "@/shared/src/model.ts";

import { GlicBridge } from "./bridge.ts";
import { GlicVoiceEngine } from "./glic-engine.ts";
import type { GlicEnginePorts } from "./glic-engine.ts";
import { BridgePath } from "./protocol.ts";
import type { ViewSnapshot } from "./view.ts";
import { ENGLISH } from "./vocabulary.ts";
import type { VoiceCommand, VoiceStatus } from "./vocabulary.ts";

const step: WalkthroughStep = {
  file: brand<ProjectPath>("src/a.ts"),
  lines: {
    start: brand<LineNumber>(1),
    end: brand<LineNumber>(2)
  },
  title: "A",
  explanation: "e",
  mermaid: undefined,
  narration: "n",
  area: undefined,
  focus: []
};
const walkthrough: Walkthrough = {
  title: "W",
  summary: "s",
  steps: [step]
};
function turn({ id, role, withWalkthrough }: { id: number; role: ChatTurn["role"]; withWalkthrough?: Walkthrough }) {
  return {
    id: brand<TurnId>(id),
    role,
    text: "t",
    walkthrough: withWalkthrough
  } satisfies ChatTurn;
}
const quiet: ViewSnapshot = {
  turns: [
    turn({
      id: 0,
      role: "user"
    })
  ],
  cursor: undefined,
  isBusy: false
};
const answered: ViewSnapshot = {
  turns: [
    turn({
      id: 0,
      role: "user"
    }),
    turn({
      id: 1,
      role: "agent",
      withWalkthrough: walkthrough
    })
  ],
  cursor: {
    turn: brand<TurnId>(1),
    stepIndex: 0
  },
  isBusy: false
};

interface Rig {
  readonly engine: GlicVoiceEngine;
  readonly bridge: GlicBridge;
  readonly opened: string[];
  readonly commands: VoiceCommand[];
  readonly statuses: VoiceStatus[];
  readonly warnings: string[];
  setSnapshot(snapshot: ViewSnapshot): void;
}

const rigs: Rig[] = [];

function rig(overrides: Partial<GlicEnginePorts> = {}) {
  let snapshot = quiet;
  const listeners = new Set<(next: ViewSnapshot) => void>();
  const bridge = new GlicBridge();
  const opened: string[] = [];
  const commands: VoiceCommand[] = [];
  const warnings: string[] = [];
  const engine = new GlicVoiceEngine({
    bridge,
    snapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stepCode: () =>
      Promise.resolve([
        {
          number: 1,
          text: "const a = 1;"
        }
      ]),
    speak: (_text: string, _voice: VoiceName) => Promise.resolve(new Uint8Array([7])),
    language: () => ENGLISH,
    briefBase: {
      role: "You are the voice.",
      style: "How you talk: briefly."
    },
    runCommand(command) {
      commands.push(command);
      return Promise.resolve("ok");
    },
    openExternal(url) {
      opened.push(url);
      return Promise.resolve(true);
    },
    warn(message) {
      warnings.push(message);
    },
    log: () => undefined,
    hintDelayMs: 20,
    ...overrides
  });
  const statuses: VoiceStatus[] = [];
  engine.onChange(status => statuses.push(status));
  const created: Rig = {
    engine,
    bridge,
    opened,
    commands,
    statuses,
    warnings,
    setSnapshot(next) {
      snapshot = next;
      for (const listener of listeners) {
        listener(next);
      }
    }
  };
  rigs.push(created);
  return created;
}

afterEach(async () => {
  for (const created of rigs.splice(0)) {
    created.engine.dispose();
    await created.bridge.dispose();
  }
});

/** The extension: reads the pair page's address, trades the code, then reports and polls with the token. */
async function pairExtension(opened: readonly string[]) {
  const url = new URL(opened[0] ?? "");
  const pairResponse = await fetch(new URL(BridgePath.PAIR, url.origin), {
    method: "POST",
    body: JSON.stringify({ code: url.searchParams.get("code") })
  });
  const pairing: {
    token: string;
    run: string;
    brief: string;
  } = JSON.parse(await pairResponse.text());
  const headers = { authorization: `Bearer ${pairing.token}` };
  return {
    pairing,
    report: (body: object) =>
      fetch(new URL(BridgePath.REPORT, url.origin), {
        method: "POST",
        headers,
        body: JSON.stringify({
          run: pairing.run,
          ...body
        })
      }),
    get(path: string, query: Record<string, string> = {}) {
      const target = new URL(path, url.origin);
      for (const [name, value] of Object.entries(query)) {
        target.searchParams.set(name, value);
      }
      return fetch(target, { headers });
    }
  };
}

function caption({
  line,
  text,
  isFinal,
  speaker = "gemini"
}: {
  line: string;
  text: string;
  isFinal: boolean;
  speaker?: string;
}) {
  return {
    kind: "caption",
    line,
    speaker,
    text,
    isFinal
  };
}

describe("GlicVoiceEngine", () => {
  it("connects, opens the pair page, goes live and ends when the window closes", async () => {
    const { engine, opened, statuses } = rig();
    await engine.start();
    expect(engine.current.state).toBe("CONNECTING");
    expect(opened).toHaveLength(1);
    const extension = await pairExtension(opened);
    expect(extension.pairing.brief).toContain("Showing the next step");
    await extension.report({
      kind: "state",
      state: "live",
      detail: ""
    });
    expect(engine.current.state).toBe("LISTENING");
    await extension.report({ kind: "closed" });
    expect(engine.current.state).toBe("IDLE");
    expect(statuses.map(status => status.state)).toEqual(["CONNECTING", "LISTENING", "IDLE"]);
  });

  it("hints that the extension is missing when nothing pairs", async () => {
    const { engine } = rig();
    await engine.start();
    await new Promise(resolve => setTimeout(resolve, 60));
    expect(engine.current.error).toMatch(/Waiting for the Chrome extension/);
  });

  it("shows Gemini's growing line as speaking and runs the cues of a final line", async () => {
    const { engine, opened, commands } = rig();
    await engine.start();
    const extension = await pairExtension(opened);
    await extension.report({
      kind: "state",
      state: "live",
      detail: ""
    });
    await extension.report(
      caption({
        line: "p-0",
        text: "Showing the",
        isFinal: false
      })
    );
    expect(engine.current.state).toBe("SPEAKING");
    expect(engine.current.captions).toEqual([
      {
        speaker: "GEMINI",
        text: "Showing the",
        isOpen: true
      }
    ]);
    await extension.report(
      caption({
        line: "p-0",
        text: "Showing the next step. Showing step 3.",
        isFinal: true
      })
    );
    await extension.report(
      caption({
        line: "p-0",
        text: "Showing the next step. Showing step 3.",
        isFinal: true
      })
    );
    await extension.report(
      caption({
        line: "u-0",
        text: "Showing the previous step",
        isFinal: true,
        speaker: "user"
      })
    );
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(commands).toEqual([
      { kind: "nextStep" },
      {
        kind: "goToStep",
        stepIndex: 2
      }
    ]);
    expect(engine.current.state).toBe("LISTENING");
  });

  it("ends the session on the end cue without forwarding it", async () => {
    const { engine, opened, commands } = rig();
    await engine.start();
    const extension = await pairExtension(opened);
    await extension.report({
      kind: "state",
      state: "live",
      detail: ""
    });
    await extension.report(
      caption({
        line: "p-0",
        text: "Goodbye. Ending the voice session.",
        isFinal: true
      })
    );
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(engine.current.state).toBe("IDLE");
    expect(commands).toEqual([]);
    expect((await extension.get(BridgePath.SESSION, { run: extension.pairing.run })).status).toBe(200);
    const session: { isWanted: boolean } = JSON.parse(
      await (await extension.get(BridgePath.SESSION, { run: extension.pairing.run })).text()
    );
    expect(session).toEqual(expect.objectContaining({ isWanted: false }));
  });

  it("announces an agent answer that arrives during the session, numbered", async () => {
    const { engine, opened, setSnapshot } = rig();
    await engine.start();
    const extension = await pairExtension(opened);
    async function poll() {
      const session: { announcement: unknown } = JSON.parse(
        await (await extension.get(BridgePath.SESSION, { run: extension.pairing.run })).text()
      );
      return session.announcement;
    }
    expect(await poll()).toBeNull();
    setSnapshot(answered);
    expect(await poll()).toEqual({
      id: 1,
      event: "walkthrough"
    });
    setSnapshot({
      ...answered,
      turns: [
        ...answered.turns,
        turn({
          id: 2,
          role: "user"
        }),
        turn({
          id: 3,
          role: "agent"
        })
      ]
    });
    expect(await poll()).toEqual({
      id: 2,
      event: "answer"
    });
  });

  it("serves the step's view, code picture and the nudge", async () => {
    const { engine, opened, setSnapshot } = rig();
    setSnapshot(answered);
    await engine.start();
    const extension = await pairExtension(opened);
    const view: { blocks: { text: string }[] } = JSON.parse(await (await extension.get(BridgePath.VIEW)).text());
    expect(view.blocks.some(block => block.text.includes("const a = 1;"))).toBe(true);
    const frame = await extension.get(BridgePath.FRAME);
    expect(frame.headers.get("content-type")).toBe("image/png");
    expect(Number(frame.headers.get("x-image-width"))).toBeGreaterThan(0);
    expect((await extension.get(BridgePath.CLIP, { event: "answer" })).status).toBe(200);
  });

  it("serves no picture without a step, and no nudge when narration is off", async () => {
    const { engine, opened } = rig({ speak: () => Promise.resolve(undefined) });
    await engine.start();
    const extension = await pairExtension(opened);
    expect((await extension.get(BridgePath.FRAME)).status).toBe(204);
    expect((await extension.get(BridgePath.CLIP, { event: "answer" })).status).toBe(503);
  });

  it("fails with a warning when the browser cannot open", async () => {
    const { engine, warnings } = rig({ openExternal: () => Promise.reject(new Error("no browser")) });
    await engine.start();
    expect(engine.current.state).toBe("ERROR");
    expect(engine.current.error).toContain("no browser");
    expect(warnings).toHaveLength(1);
  });

  it("reports a failed Live as an error and a taken-over window as idle", async () => {
    const first = rig();
    await first.engine.start();
    const extension = await pairExtension(first.opened);
    await extension.report({
      kind: "state",
      state: "failed",
      detail: ""
    });
    expect(first.engine.current).toMatchObject({
      state: "ERROR",
      error: "Gemini Live failed"
    });
    await first.engine.start();
    first.engine.detached();
    expect(first.engine.current).toMatchObject({
      state: "IDLE",
      error: "Another window started a voice session"
    });
  });
});
