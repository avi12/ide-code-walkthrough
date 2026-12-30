import { describe, expect, it } from "vitest";

import { isNotFound } from "@/shared/src/system-error.ts";

import { runTool, ToolFailure } from "./run-tool.ts";

const TIMEOUT_MS = 20_000;

function runNode({ script, input }: { script: string; input?: string }) {
  return runTool({
    command: process.execPath,
    args: ["-e", script],
    timeoutMs: TIMEOUT_MS,
    environment: {
      TOLD: "yes"
    },
    ...(input === undefined ? {} : { input })
  });
}

function failureOf(run: Promise<string>) {
  return run.then(
    () => undefined,
    (error: unknown) => (error instanceof ToolFailure ? error : undefined)
  );
}

describe("a program run to its end", () => {
  it("is given its input and answers what it printed", async () => {
    const script = "process.stdin.on('data', text => process.stdout.write(process.env.TOLD + ' ' + text))";
    expect(
      await runNode({
        script,
        input: "é"
      })
    ).toBe("yes é");
  });

  it("fails with its own words and number", async () => {
    const failure = await failureOf(runNode({ script: "console.error('no such item'); process.exit(44)" }));
    expect(failure).toMatchObject({
      message: "no such item",
      exitCode: 44
    });
    expect(isNotFound(failure?.cause)).toBe(false);
  });

  it("tells one that is not installed", async () => {
    const failure = await failureOf(
      runTool({
        command: "no-such-program-of-ours",
        timeoutMs: TIMEOUT_MS
      })
    );
    expect(failure?.exitCode).toBeUndefined();
    expect(isNotFound(failure?.cause)).toBe(true);
  });
});
