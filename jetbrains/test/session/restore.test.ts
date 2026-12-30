import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import type { StepHostMessage } from "@ide-code-walkthrough/shared/protocol";
import { describe, expect, it, vi } from "vitest";

import { memento } from "@/jetbrains/src/ide/memento.ts";
import { createUiMemory } from "@/jetbrains/src/view/memory/ui-memory.ts";
import { fakeBackend, fakePorts, WALKTHROUGH_ANSWER } from "@/jetbrains/test/fakes.ts";

function lastStep(messages: readonly StepHostMessage[]) {
  return messages.findLast(message => message.type === "step")?.data;
}

describe("the walkthrough across a restart", () => {
  it("comes back at its step, silently and without taking the keyboard", async () => {
    const fake = fakePorts({
      backend: fakeBackend({ answer: WALKTHROUGH_ANSWER }),
      values: {
        agent: "ollama",
        "narration.autoPlay": true
      }
    });
    const first = createCoreHost({ ports: fake.ports });
    first.ask("How does login work?");
    await vi.waitFor(() => expect(first.session.current.cursor).toBeDefined());
    first.next();
    const left = first.session.current;
    await vi.waitFor(() => expect(lastStep(fake.stepMessages)?.index).toBe(left.cursor?.stepIndex));
    await vi.waitFor(() => expect(fake.editorLog.some(line => line.startsWith("card"))).toBe(true));
    first.dispose();
    fake.editorLog.length = 0;
    fake.stepMessages.length = 0;

    const second = createCoreHost({ ports: fake.ports });
    second.restoreOpenChat();

    expect(second.session.current.cursor).toEqual(left.cursor);
    expect(second.session.current.turns).toEqual(left.turns);
    expect(lastStep(fake.stepMessages)?.isAutoPlay).toBe(false);
    second.publish();
    expect(lastStep(fake.stepMessages)?.isAutoPlay).toBe(false);
    await vi.waitFor(() => expect(fake.editorLog.some(line => line.startsWith("card"))).toBe(true));
    // The file comes forward without taking the keyboard
    expect(fake.editorLog.filter(line => line.startsWith("open "))).toEqual(["open /work/src/app.ts:9 unfocused"]);
    second.dispose();
  });

  it("goes on after a hot swap with what the last version knew, before it has looked for anything itself", async () => {
    const fake = fakePorts({
      backend: fakeBackend({ answer: WALKTHROUGH_ANSWER }),
      values: {
        agent: "ollama"
      }
    });
    const first = createCoreHost({ ports: fake.ports });
    first.ask("How does login work?");
    await vi.waitFor(() => expect(first.session.current.cursor).toBeDefined());
    const { turns, cursor, agent, offeredAgents } = first.session.current;
    const left = first.handOver();
    first.dispose({ isHandedOver: true });

    const second = createCoreHost({ ports: fake.ports });
    second.takeOver(left);

    expect(second.session.current).toMatchObject({
      turns,
      cursor,
      agent,
      offeredAgents
    });
    second.dispose();
  });

  it("starts as usual with nothing left, or with what another version wrote otherwise", () => {
    const fake = fakePorts({
      backend: fakeBackend({ answer: "" }),
      values: {}
    });
    const host = createCoreHost({ ports: fake.ports });
    host.takeOver(undefined);
    host.takeOver({
      chat: "another shape",
      run: 1,
      found: {
        offeredAgents: "none"
      }
    });
    expect(host.session.current.turns).toEqual([]);
    host.dispose();
  });

  it("stays empty after the chat was cleared", async () => {
    const fake = fakePorts({
      backend: fakeBackend({ answer: WALKTHROUGH_ANSWER }),
      values: {
        agent: "ollama"
      }
    });
    const first = createCoreHost({ ports: fake.ports });
    first.ask("How does login work?");
    await vi.waitFor(() => expect(first.session.current.cursor).toBeDefined());
    first.reset();
    first.dispose();

    const second = createCoreHost({ ports: fake.ports });
    second.restoreOpenChat();

    expect(second.session.current.turns).toEqual([]);
    second.dispose();
  });
});

describe("what was typed", () => {
  it("is read back by the next plugin, and survives an unreadable field", () => {
    const stored = new Map<string, string>();
    const store = memento({
      getItem: key => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value)
    });
    const memory = createUiMemory(store);
    memory.keep({
      prompt: "half a question",
      reply: "half a reply",
      selections: {
        prompt: {
          selectionStart: 2,
          selectionEnd: 4
        }
      },
      chatScrollTop: 120
    });
    memory.flush();

    expect(createUiMemory(store).read()).toMatchObject({
      prompt: "half a question",
      selections: {
        prompt: {
          selectionStart: 2,
          selectionEnd: 4
        }
      },
      chatScrollTop: 120
    });
    void store.update("codeWalkthrough.ui", {
      prompt: 5,
      reply: "kept"
    });
    expect(createUiMemory(store).read()).toMatchObject({
      prompt: "",
      reply: "kept"
    });
  });
});
