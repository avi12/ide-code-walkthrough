import { describe, expect, it } from "vitest";

import type { AgentId } from "@/shared/src/agent-contract.ts";
import { ago, HOUR, now } from "@/shared/src/node/pade/pade-test-support.ts";
import { padeEndpoint, padeSessionId, PadeToken } from "@/shared/src/node/pade/types.ts";
import type { BridgeCandidate, DetectionFacts, EpochMillis, PadeSessionRecord } from "@/shared/src/node/pade/types.ts";
import { sessionId } from "@/shared/src/walkthrough/model/brands.ts";

import { decideLink, RECORD_RETENTION_MS } from "./link-decision.ts";

function id(text: string) {
  const value = sessionId(text);
  if (value === undefined) {
    throw new Error("blank id");
  }

  return value;
}

const MINUTE = 60_000;
const DAY = 24 * HOUR;

describe("link decision", () => {
  const nothing: DetectionFacts = {
    bridges: [],
    conversationFromEnvironment: undefined,
    launchEvidence: new Set(),
    records: [],
    now
  };
  function bridge({
    session,
    updatedAt,
    isWriterAlive
  }: {
    session: string;
    updatedAt: EpochMillis;
    isWriterAlive: boolean;
  }) {
    return {
      file: {
        projectRoot: "C:\\repositories\\me\\pade",
        endpoint: padeEndpoint(`\\\\.\\pipe\\pade-ide-bridge-${session}`),
        token: new PadeToken("token"),
        processId: 1,
        session: padeSessionId(session),
        agent: "codex",
        conversationId: id(`conversation-${session}`),
        updatedAt
      },
      isWriterAlive
    } satisfies BridgeCandidate;
  }
  function record({ name, age, agent = "claude" }: { name: string; age: number; agent?: AgentId }) {
    return {
      conversationId: id(name),
      agent,
      lastActive: ago(age)
    } satisfies PadeSessionRecord;
  }

  it("nothing tying the project to PADE is no link", () => {
    expect(decideLink(nothing)).toBeUndefined();
  });

  it("old records alone are no link", () => {
    expect(
      decideLink({
        ...nothing,
        records: [
          record({
            name: "a",
            age: 5 * MINUTE
          })
        ]
      })
    ).toBeUndefined();
  });

  it("the newest live bridge wins over everything", () => {
    const link = decideLink({
      ...nothing,
      launchEvidence: new Set(["padeAncestor"]),
      bridges: [
        bridge({
          session: "old",
          updatedAt: ago(2 * HOUR),
          isWriterAlive: true
        }),
        bridge({
          session: "new",
          updatedAt: ago(MINUTE),
          isWriterAlive: true
        }),
        bridge({
          session: "dead",
          updatedAt: now,
          isWriterAlive: false
        })
      ],
      conversationFromEnvironment: id("a"),
      records: [
        record({
          name: "a",
          age: MINUTE
        })
      ]
    });

    expect(link?.kind === "bridge" && link.padeSessionId).toBe("new");
  });

  it("the agent terminal the editor started from is resumed", () => {
    const link = decideLink({
      ...nothing,
      conversationFromEnvironment: id("a"),
      launchEvidence: new Set(["agentTerminalEnvironment"]),
      records: [
        record({
          name: "a",
          age: 3 * DAY
        }),
        record({
          name: "b",
          age: MINUTE
        })
      ]
    });

    expect(link).toEqual({
      kind: "resume",
      conversationId: "a",
      agent: "claude"
    });
  });

  it("an agent terminal of another project falls back to this project's newest record", () => {
    const link = decideLink({
      ...nothing,
      conversationFromEnvironment: id("elsewhere"),
      launchEvidence: new Set(["agentTerminalEnvironment"]),
      records: [
        record({
          name: "b",
          age: 2 * DAY
        })
      ]
    });

    expect(link).toEqual({
      kind: "resume",
      conversationId: "b",
      agent: "claude"
    });
  });

  it("a bridge whose PADE quit resumes its conversation", () => {
    const link = decideLink({
      ...nothing,
      launchEvidence: new Set(["padeAncestor"]),
      bridges: [
        bridge({
          session: "dead",
          updatedAt: ago(HOUR),
          isWriterAlive: false
        })
      ]
    });

    expect(link).toEqual({
      kind: "resume",
      conversationId: "conversation-dead",
      agent: "codex"
    });
  });

  it("a bridge past retention is ignored", () => {
    const tooOld = ago(RECORD_RETENTION_MS + MINUTE);

    expect(
      decideLink({
        ...nothing,
        bridges: [
          bridge({
            session: "dead",
            updatedAt: tooOld,
            isWriterAlive: false
          })
        ]
      })
    ).toBeUndefined();
  });

  it("a PADE launched editor resumes the newest record within retention", () => {
    const link = decideLink({
      ...nothing,
      launchEvidence: new Set(["padeAppEnvironment"]),
      records: [
        record({
          name: "older",
          age: 3 * DAY
        }),
        record({
          name: "newer",
          age: DAY,
          agent: "codex"
        }),
        record({
          name: "expired",
          age: 15 * DAY
        })
      ]
    });

    expect(link).toEqual({
      kind: "resume",
      conversationId: "newer",
      agent: "codex"
    });
  });

  it("a live bridge is a link even in an editor PADE did not launch", () => {
    const link = decideLink({
      ...nothing,
      bridges: [
        bridge({
          session: "live",
          updatedAt: now,
          isWriterAlive: true
        })
      ]
    });

    expect(link?.kind).toBe("bridge");
  });

  it("a PADE that did not launch the editor offers no recorded conversation to resume", () => {
    const link = decideLink({
      ...nothing,
      bridges: [
        bridge({
          session: "dead",
          updatedAt: now,
          isWriterAlive: false
        })
      ],
      conversationFromEnvironment: sessionId("a"),
      records: [
        record({
          name: "a",
          age: HOUR
        })
      ]
    });

    expect(link).toBeUndefined();
  });
});
