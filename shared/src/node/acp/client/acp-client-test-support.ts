import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import operatingSystem from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";

import { afterEach, beforeEach } from "vitest";

import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import type { SessionId } from "@/shared/src/model.ts";
import { createProjectScope } from "@/shared/src/node/project-scope.ts";
import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

import { AcpClient } from "./acp-client.ts";
import { scopedFileReader } from "./acp-files.ts";

export type Json = Record<string, unknown>;

interface Behavior {
  /** Reacts to a request from the client; returns the `result`, or an `error` to fail it. */
  readonly onRequest?: (method: string, params: Json, fake: FakeAgent) => Json | { error: Json } | "silent" | undefined;
}

/** An in-memory ACP agent: the client's output is its input and the other way round. */
export function createFakeAgent(behavior: Behavior) {
  const toClient = new PassThrough();
  const fromClient = new PassThrough();
  const received: Json[] = [];
  const replies: Json[] = [];

  function say(message: Json) {
    toClient.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        ...message
      })}\n`
    );
  }

  const fake = {
    toClient,
    fromClient,
    received,
    replies,
    say,
    sayRaw(line: string) {
      toClient.write(`${line}\n`);
    },
    update(update: Json) {
      say({
        method: "session/update",
        params: {
          sessionId: "s1",
          update
        }
      });
    },
    exit() {
      toClient.end();
    }
  } as const;

  function handle(message: Json) {
    received.push(message);
    const method = String(message["method"]);
    const raw = message["params"];
    const params = isRecord(raw) ? raw : {};
    const isResponse = message["method"] === undefined;
    if (isResponse) {
      replies.push(message);
      return;
    }

    const isNotification = message["id"] === undefined;
    if (isNotification) {
      behavior.onRequest?.(method, params, fake);
      return;
    }

    const answer = behavior.onRequest?.(method, params, fake) ?? defaultResult(method);
    if (answer === "silent") {
      return;
    }

    if ("error" in answer) {
      say({
        id: message["id"],
        error: answer["error"]
      });
      return;
    }

    say({
      id: message["id"],
      result: answer
    });
  }

  let buffer = "";
  fromClient.setEncoding("utf8");
  fromClient.on("data", (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const parsed: unknown = JSON.parse(line);
      if (isRecord(parsed)) {
        handle(parsed);
      }
    }
  });
  return fake;
}

/** An in-memory agent made by `createFakeAgent`. */
export interface FakeAgent {
  readonly toClient: PassThrough;
  readonly fromClient: PassThrough;
  readonly received: Json[];
  readonly replies: Json[];
  readonly say: (message: Json) => void;
  readonly sayRaw: (line: string) => void;
  readonly update: (update: Json) => void;
  readonly exit: () => void;
}

function defaultResult(method: string) {
  switch (method) {
    case "initialize":
      return {
        protocolVersion: 1,
        agentCapabilities: {
          loadSession: false
        }
      };
    case "session/new":
      return { sessionId: "s1" };
    case "session/prompt":
      return { stopReason: "end_turn" };
    default:
      return {};
  }
}

/** A temporary project folder per test, and clients connected to a fake agent inside it. Call it in a `describe`. */
export function useAcpProject() {
  let root = "";

  beforeEach(() => {
    root = mkdtempSync(path.join(operatingSystem.tmpdir(), "acp-"));
    mkdirSync(path.join(root, "src"));
    writeFileSync(path.join(root, "src/a.txt"), "one\ntwo\nthree\n");
  });

  afterEach(() => {
    rmSync(root, {
      recursive: true,
      force: true
    });
  });

  function connect(behavior: Behavior = {}) {
    const agent = createFakeAgent(behavior);
    const client = new AcpClient({
      input: agent.toClient,
      output: agent.fromClient,
      files: scopedFileReader(
        createProjectScope({
          root,
          maxFileBytes: 100_000
        })
      ),
      projectRoot: root,
      clientInfo: {
        name: "test",
        title: "Test",
        version: "0"
      }
    });
    return {
      agent,
      client
    };
  }

  return {
    connect,
    root: () => root
  };
}

export function run({ client, resume }: { client: AcpClient; resume?: SessionId }) {
  const signals: StreamSignal[] = [];
  const outcome = client.prompt({
    text: "hello",
    resumeSessionId: resume,
    onSignal: signal => signals.push(signal)
  });
  return {
    signals,
    outcome
  };
}

export function replyTo({ agent, id }: { agent: FakeAgent; id: number }) {
  return agent.replies.find(reply => reply["id"] === id);
}
