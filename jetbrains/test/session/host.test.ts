import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { fakeBackend, fakePorts, WALKTHROUGH_ANSWER } from "@/jetbrains/test/fakes.ts";
import { createGuard } from "@/shared/src/guard.ts";

const dataSchema = z.looseObject({ data: z.unknown() });

function isOfType(type: string) {
  return createGuard(z.looseObject({ type: z.literal(type) }));
}

function lastOfType({ messages, type }: { messages: readonly unknown[]; type: string }) {
  return messages.filter(isOfType(type)).at(-1);
}

function dataOf(message: unknown) {
  return dataSchema.safeParse(message).data?.data;
}

function startHost(values: Record<string, unknown> = { agent: "ollama" }) {
  const backend = fakeBackend({ answer: WALKTHROUGH_ANSWER });
  const fake = fakePorts({
    backend,
    values
  });
  return {
    ...fake,
    backend,
    host: createCoreHost({ ports: fake.ports })
  };
}

describe("a question answered with a walkthrough, through the IDE ports", () => {
  let run: ReturnType<typeof startHost>;

  beforeEach(async () => {
    run = startHost();
    run.host.handle({ type: "ready" });
    run.host.handle({
      type: "ask",
      text: "How does login work?"
    });
    await vi.waitFor(() =>
      expect(
        dataOf(
          lastOfType({
            messages: run.chatMessages,
            type: "state"
          })
        )
      ).toMatchObject({ stepCount: 2 })
    );
  });

  afterEach(() => {
    run.host.dispose();
  });

  it("asks the agent with the project root and the question", () => {
    const [request] = run.backend.requests;
    expect(request?.projectRoot).toBe("/work");
    expect(request?.prompt).toContain("How does login work?");
  });

  it("publishes the first step to the chat and to the step card", () => {
    expect(
      dataOf(
        lastOfType({
          messages: run.chatMessages,
          type: "state"
        })
      )
    ).toMatchObject({
      isBusy: false,
      currentStepTitle: "Entry",
      cursor: {
        turn: 1,
        stepIndex: 0
      }
    });
    expect(
      dataOf(
        lastOfType({
          messages: run.stepMessages,
          type: "step"
        })
      )
    ).toMatchObject({
      title: "Entry",
      location: "src/app.ts:3-6",
      count: 2
    });
  });

  it("opens the file, lights the step's lines and puts the card under them", async () => {
    await vi.waitFor(() => expect(run.editorLog).toContain("card after 5"));
    expect(run.editorLog).toEqual(["open /work/src/app.ts:2", "mark 2-5 additionalSyntax", "card after 5", "scroll 2"]);
  });

  it("moves the card and the lines to the next step on a page message", async () => {
    await vi.waitFor(() => expect(run.editorLog).toContain("card after 5"));
    run.host.handle({ type: "next" });
    await vi.waitFor(() => expect(run.editorLog).toContain("card moves after 11"));
    expect(
      dataOf(
        lastOfType({
          messages: run.stepMessages,
          type: "step"
        })
      )
    ).toMatchObject({ title: "Then" });
    expect(run.editorLog).toContain("unmark 2-5");
    expect(run.editorLog).toContain("card moves after 11");
  });

  it("puts the lit lines and the card away when a new chat starts", async () => {
    await vi.waitFor(() => expect(run.editorLog).toContain("card after 5"));
    run.host.handle({ type: "reset" });
    await vi.waitFor(() => expect(run.editorLog).toContain("card gone"));
    expect(run.editorLog).toContain("unmark 2-5");
  });

  it("lights the sentence being spoken on top of the step", async () => {
    await vi.waitFor(() => expect(run.editorLog).toContain("card after 5"));
    run.host.handle({
      type: "narrationFocus",
      sentence: 1
    });
    await vi.waitFor(() => expect(run.editorLog).toContain("mark 4-5 selection"));
  });

  it("sends the narration of the step to the card", async () => {
    run.host.handle({ type: "narrate" });
    await vi.waitFor(() =>
      expect(
        lastOfType({
          messages: run.stepMessages,
          type: "narration"
        })
      ).toBeDefined()
    );
    expect(run.narration.texts).toEqual(["First sentence. Second sentence."]);
  });

  it("tells the actions where the walkthrough is: Next on, Previous off at the first step", () => {
    expect(run.contexts.at(-1)).toEqual({
      canNext: true,
      canPrevious: false,
      isEditorShown: true
    });
  });

  it("takes the card and the lines off while Show in the Editor is off, and brings them back", async () => {
    await vi.waitFor(() => expect(run.editorLog).toContain("card after 5"));
    await run.host.toggleEditor();
    expect(run.contexts.at(-1)?.isEditorShown).toBe(false);
    expect(run.editorLog.slice(-2)).toEqual(expect.arrayContaining(["card gone"]));
    run.host.handle({ type: "next" });
    expect(run.editorLog.filter(entry => entry.startsWith("card after"))).toHaveLength(1);
    await run.host.toggleEditor();
    await vi.waitFor(() => expect(run.editorLog.filter(entry => entry.startsWith("card after"))).toHaveLength(2));
  });

  it("keeps the finished chat in the project's recents", async () => {
    await vi.waitFor(() =>
      expect(
        dataOf(
          lastOfType({
            messages: run.chatMessages,
            type: "state"
          })
        )
      ).toMatchObject({ recents: [{ title: expect.any(String) }] })
    );
  });

  it("ignores a message that is not one a page can send", () => {
    const before = run.chatMessages.length;
    run.host.handle({ type: "formatDisk" });
    run.host.handle("next");
    expect(run.chatMessages).toHaveLength(before);
  });
});

describe("narration turned off", () => {
  it("says so instead of narrating", async () => {
    const run = startHost({
      agent: "ollama",
      "narration.enabled": false
    });
    run.host.handle({
      type: "ask",
      text: "q"
    });
    await vi.waitFor(() =>
      expect(
        dataOf(
          lastOfType({
            messages: run.chatMessages,
            type: "state"
          })
        )
      ).toMatchObject({ stepCount: 2 })
    );
    run.host.handle({ type: "narrate" });
    await vi.waitFor(() => expect(run.informed).toHaveLength(1));
    expect(run.narration.texts).toEqual([]);
    run.host.dispose();
  });
});

describe("the chat prompt", () => {
  it("is focused with the text given, and again when the page reports ready", () => {
    const run = startHost();
    run.host.focusPrompt("How does this work? (src/app.ts, line 3)");
    expect(
      lastOfType({
        messages: run.chatMessages,
        type: "focusPrompt"
      })
    ).toMatchObject({
      data: {
        text: "How does this work? (src/app.ts, line 3)"
      }
    });
    run.host.handle({ type: "ready" });
    expect(run.chatMessages.filter(isOfType("focusPrompt"))).toHaveLength(2);
    run.host.dispose();
  });
});
