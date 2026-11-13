import { request as httpRequest } from "node:http";

import { afterEach, describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import { validateJson } from "@/shared/src/walkthrough/schemas.ts";
import type { SchemaName } from "@/shared/src/walkthrough/schemas.ts";

import { GlicBridge } from "./bridge.ts";
import type { BridgeStart, GlicClient } from "./bridge.ts";
import { bridgeToken, isAuthorized, newBridgeToken, newPairingCode, newRunId } from "./ids.ts";
import type { RunId } from "./ids.ts";
import { BridgePath, CODE_PARAMETER, INSTALLED_ATTRIBUTE, LIVE_STATES, MAX_BODY_BYTES } from "./protocol.ts";
import type { BridgeReport, Picture, SessionState } from "./protocol.ts";
import { parseQuery, parseReport, sessionJson, viewJson } from "./router.ts";
import { buildView, EMPTY_VIEW_SNAPSHOT } from "./view.ts";

const RUN = brand<RunId>("run-1");

class FakeClient implements GlicClient {
  readonly reports: {
    run: RunId;
    report: BridgeReport;
  }[] = [];
  paired = 0;
  detachedCount = 0;
  frame: Picture | undefined;

  pairingFor() {
    this.paired += 1;
    return {
      title: "Code Walkthrough",
      brief: "Reply Ready."
    };
  }

  session() {
    return Promise.resolve<SessionState>({
      isWanted: true,
      viewId: "v1",
      title: "Code Walkthrough",
      announcement: {
        id: 2,
        event: "walkthrough"
      }
    });
  }

  view() {
    return Promise.resolve(
      buildView({
        snapshot: EMPTY_VIEW_SNAPSHOT,
        code: undefined
      })
    );
  }

  picture() {
    return Promise.resolve(this.frame);
  }

  nudge(event: string) {
    return Promise.resolve(event === "walkthrough" ? new Uint8Array([1, 2, 3]) : undefined);
  }

  report({ run, report }: { run: RunId; report: BridgeReport }) {
    this.reports.push({
      run,
      report
    });
  }

  detached() {
    this.detachedCount += 1;
  }
}

const bridges: GlicBridge[] = [];

async function startBridge({ client, run = RUN }: { client: GlicClient; run?: RunId }) {
  const bridge = new GlicBridge();
  bridges.push(bridge);
  const started: BridgeStart = await bridge.attach({
    client,
    run
  });
  if (started.kind !== "ready") {
    throw new Error(started.reason);
  }

  const url = new URL(started.url);
  return {
    bridge,
    url,
    origin: url.origin,
    code: url.searchParams.get(CODE_PARAMETER) ?? ""
  };
}

afterEach(async () => {
  await Promise.all(bridges.splice(0).map(bridge => bridge.dispose()));
});

function pair({ origin, code }: { origin: string; code: string }) {
  return fetch(new URL(BridgePath.PAIR, origin), {
    method: "POST",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({ code }),
    credentials: "omit",
    cache: "no-store"
  });
}

/** What the extension does after the pairing page: trade the code for the token, then call with the bearer. */
async function pairedSession(client: GlicClient) {
  const started = await startBridge({ client });
  const response = await pair({
    origin: started.origin,
    code: started.code
  });
  const pairing: {
    token: string;
    run: string;
    title: string;
    brief: string;
  } = JSON.parse(await response.text());
  function call({ path, init = {}, query = {} }: { path: string; init?: RequestInit; query?: Record<string, string> }) {
    const url = new URL(path, started.origin);
    for (const [name, value] of Object.entries(query)) {
      url.searchParams.set(name, value);
    }
    return fetch(url, {
      ...init,
      headers: {
        ...init.headers,
        authorization: `Bearer ${pairing.token}`
      },
      credentials: "omit",
      cache: "no-store"
    });
  }
  return {
    ...started,
    pairing,
    response,
    call
  };
}

function expectSchema({ name, body }: { name: SchemaName; body: string }) {
  expect(
    validateJson({
      name,
      json: body
    })
  ).toEqual({ kind: "valid" });
}

describe("tokens", () => {
  it("takes only the exact bearer token", () => {
    const token = bridgeToken("s3cret");
    expect(token).toBeDefined();

    if (token === undefined) {
      return;
    }

    expect(
      isAuthorized({
        token,
        authorization: "Bearer s3cret"
      })
    ).toBe(true);
    for (const wrong of ["Bearer s3cret2", "bearer s3cret", "s3cret", "", undefined]) {
      expect(
        isAuthorized({
          token,
          authorization: wrong
        })
      ).toBe(false);
    }
  });

  it("makes fresh url-safe secrets", () => {
    expect(newBridgeToken()).not.toBe(newBridgeToken());
    expect(newPairingCode()).toMatch(/^[\w-]{16,}$/);
    expect(newRunId()).toMatch(/^[\w-]+$/);
  });
});

describe("parseQuery", () => {
  it("decodes names and values, keeps the first of a repeated name and skips malformed parts", () => {
    expect(Object.fromEntries(parseQuery("run=a+b&event=walkthrough&run=second&empty=&bad=%zz"))).toEqual({
      run: "a b",
      event: "walkthrough",
      empty: ""
    });
    expect(parseQuery(undefined).size).toBe(0);
  });
});

describe("parseReport", () => {
  it("reads the reports the extension sends", () => {
    expect(
      parseReport({
        body: JSON.stringify({
          run: "r",
          kind: "state",
          state: "live",
          detail: ""
        })
      })?.report
    ).toEqual({
      kind: "state",
      state: "live",
      detail: ""
    });
    expect(
      parseReport({
        body: JSON.stringify({
          run: "r",
          kind: "caption",
          line: "p-0",
          speaker: "gemini",
          text: "Hi",
          isFinal: true
        })
      })?.report
    ).toEqual({
      kind: "caption",
      line: "p-0",
      speaker: "gemini",
      text: "Hi",
      isFinal: true
    });
    expect(
      parseReport({
        body: JSON.stringify({
          run: "r",
          kind: "closed"
        })
      })?.report
    ).toEqual({ kind: "closed" });
  });

  it("cuts long text and refuses what breaks the schema", () => {
    const long = parseReport({
      body: JSON.stringify({
        run: "r",
        kind: "state",
        state: "failed",
        detail: "x".repeat(5000)
      })
    });
    expect(long?.report.kind === "state" && long.report.detail.length).toBe(4000);
    for (const body of [
      {
        run: "r",
        kind: "state",
        state: "dancing"
      },
      { kind: "closed" },
      {
        run: "r",
        kind: "caption",
        speaker: "bot",
        text: "x",
        line: "1",
        isFinal: true
      },
      {
        run: "r",
        kind: "caption",
        line: "",
        speaker: "user",
        text: "x",
        isFinal: true
      }
    ]) {
      expect(parseReport({ body: JSON.stringify(body) })).toBeUndefined();
    }
    expect(parseReport({ body: "not json" })).toBeUndefined();
  });

  it("takes every state the plugin knows", () => {
    for (const state of LIVE_STATES) {
      expect(
        parseReport({
          body: JSON.stringify({
            run: "r",
            kind: "state",
            state
          })
        })
      ).toBeDefined();
    }
  });
});

describe("response shapes", () => {
  it("match their schemas, with and without an announcement", () => {
    const idle: SessionState = {
      isWanted: false,
      viewId: "",
      title: "",
      announcement: undefined
    };
    expectSchema({
      name: "bridge-session-response",
      body: JSON.stringify(sessionJson(idle))
    });
    expectSchema({
      name: "bridge-session-response",
      body: JSON.stringify(
        sessionJson({
          ...idle,
          announcement: {
            id: 1,
            event: "answer"
          }
        })
      )
    });
    expectSchema({
      name: "bridge-view-response",
      body: JSON.stringify(
        viewJson({
          id: "v",
          title: "T",
          blocks: [
            {
              kind: "heading",
              text: "x"
            },
            {
              kind: "paragraph",
              text: "y"
            }
          ]
        })
      )
    });
  });
});

describe("the bridge server, driven as the extension drives it", () => {
  it("serves the pairing page without a token, holding no secret", async () => {
    const { origin } = await startBridge({ client: new FakeClient() });
    const page = await fetch(new URL(BridgePath.PAIR_PAGE, origin));
    const html = await page.text();
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toContain("text/html");
    expect(html).toContain(INSTALLED_ATTRIBUTE);
    expect(page.headers.get("referrer-policy")).toBe("no-referrer");
    expect(page.headers.get("content-security-policy")).toMatch(/^default-src 'none'/);
  });

  it("opens the pair page on 127.0.0.1 with a code the extension's parser accepts", async () => {
    const { url } = await startBridge({ client: new FakeClient() });
    expect(url.hostname).toBe("127.0.0.1");
    expect(url.pathname).toBe(BridgePath.PAIR_PAGE);
    expect(url.searchParams.get(CODE_PARAMETER)).toMatch(/^[\w-]{16,128}$/);
  });

  it("trades the one-time code for the token once", async () => {
    const client = new FakeClient();
    const { response, pairing, origin, code } = await pairedSession(client);
    expect(response.status).toBe(200);
    expect(pairing).toMatchObject({
      run: "run-1",
      title: "Code Walkthrough",
      brief: "Reply Ready."
    });
    expect(pairing.token.length).toBeGreaterThan(16);
    expectSchema({
      name: "bridge-pair-response",
      body: JSON.stringify(pairing)
    });
    expect(
      (
        await pair({
          origin,
          code
        })
      ).status
    ).toBe(403);
    expect(
      (
        await pair({
          origin,
          code: "wrong-code-wrong-code"
        })
      ).status
    ).toBe(403);
    expect(client.paired).toBe(1);
  });

  it("answers 400 to a malformed or schema-breaking pair body", async () => {
    const { origin } = await startBridge({ client: new FakeClient() });
    for (const body of ["nope", "{}", JSON.stringify({ code: 5 })]) {
      const response = await fetch(new URL(BridgePath.PAIR, origin), {
        method: "POST",
        body
      });
      expect(response.status).toBe(400);
    }
  });

  it("polls the session by run, the view, the picture and the nudge", async () => {
    const client = new FakeClient();
    const { call } = await pairedSession(client);
    const session = await call({
      path: BridgePath.SESSION,
      query: {
        run: "run-1"
      }
    });
    const sessionBody = await session.text();
    expect(session.status).toBe(200);
    expect(JSON.parse(sessionBody)).toEqual({
      isWanted: true,
      viewId: "v1",
      title: "Code Walkthrough",
      announcement: {
        id: 2,
        event: "walkthrough"
      }
    });
    expectSchema({
      name: "bridge-session-response",
      body: sessionBody
    });
    const stale = await call({
      path: BridgePath.SESSION,
      query: {
        run: "old"
      }
    });
    const staleSession: { isWanted: boolean } = JSON.parse(await stale.text());
    expect(staleSession.isWanted).toBe(false);
    expect((await call({ path: BridgePath.SESSION })).status).toBe(400);

    const view = await call({ path: BridgePath.VIEW });
    expect(view.headers.get("cache-control")).toBe("no-store");
    expect(view.headers.get("access-control-allow-origin")).toBeNull();
    expectSchema({
      name: "bridge-view-response",
      body: await view.text()
    });

    expect((await call({ path: BridgePath.FRAME })).status).toBe(204);

    const clip = await call({
      path: BridgePath.CLIP,
      query: {
        event: "walkthrough"
      }
    });
    expect(clip.headers.get("content-type")).toBe("audio/mpeg");
    expect([...new Uint8Array(await clip.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(
      (
        await call({
          path: BridgePath.CLIP,
          query: {
            event: "answer"
          }
        })
      ).status
    ).toBe(503);
    expect(
      (
        await call({
          path: BridgePath.CLIP,
          query: {
            event: "dance"
          }
        })
      ).status
    ).toBe(400);
  });

  it("serves the picture with its size in the headers", async () => {
    const client = new FakeClient();
    client.frame = {
      bytes: new Uint8Array([9, 9]),
      mimeType: "image/png",
      width: 640,
      height: 480
    };
    const { call } = await pairedSession(client);
    const frame = await call({ path: BridgePath.FRAME });
    expect(frame.status).toBe(200);
    expect(frame.headers.get("content-type")).toBe("image/png");
    expect(frame.headers.get("x-image-width")).toBe("640");
    expect(frame.headers.get("x-image-height")).toBe("480");
    expect([...new Uint8Array(await frame.arrayBuffer())]).toEqual([9, 9]);
  });

  it("takes the reports the extension sends and answers 400 to the rest", async () => {
    const client = new FakeClient();
    const { call } = await pairedSession(client);
    function post(body: unknown) {
      return call({
        path: BridgePath.REPORT,
        init: {
          method: "POST",
          body: typeof body === "string" ? body : JSON.stringify(body)
        }
      });
    }
    expect(
      (
        await post({
          run: "run-1",
          kind: "state",
          state: "live",
          detail: ""
        })
      ).status
    ).toBe(204);
    expect(
      (
        await post({
          run: "run-1",
          kind: "caption",
          line: "p-0",
          speaker: "gemini",
          text: "Hi",
          isFinal: true
        })
      ).status
    ).toBe(204);
    expect(
      (
        await post({
          run: "run-1",
          kind: "closed"
        })
      ).status
    ).toBe(204);
    expect(
      (
        await post({
          run: "run-1",
          kind: "state",
          state: "dancing"
        })
      ).status
    ).toBe(400);
    expect((await post({ kind: "closed" })).status).toBe(400);
    expect((await post("not json")).status).toBe(400);
    expect(client.reports.map(entry => entry.report.kind)).toEqual(["state", "caption", "closed"]);
  });

  it("ignores a report for another run", async () => {
    const client = new FakeClient();
    const { call } = await pairedSession(client);
    const response = await call({
      path: BridgePath.REPORT,
      init: {
        method: "POST",
        body: JSON.stringify({
          run: "other",
          kind: "closed"
        })
      }
    });
    expect(response.status).toBe(204);
    expect(client.reports).toEqual([]);
  });

  it("refuses every call without the token, and checks method and path", async () => {
    const { origin, call } = await pairedSession(new FakeClient());
    for (const path of [BridgePath.SESSION, BridgePath.VIEW, BridgePath.FRAME, BridgePath.CLIP]) {
      expect((await fetch(new URL(path, origin))).status).toBe(401);
      expect(
        (
          await fetch(new URL(path, origin), {
            headers: {
              authorization: "Bearer wrong"
            }
          })
        ).status
      ).toBe(401);
    }
    expect(
      (
        await fetch(new URL(BridgePath.REPORT, origin), {
          method: "POST",
          body: "{}"
        })
      ).status
    ).toBe(401);
    expect(
      (
        await call({
          path: BridgePath.VIEW,
          init: {
            method: "POST"
          }
        })
      ).status
    ).toBe(405);
    expect((await call({ path: BridgePath.REPORT })).status).toBe(405);
    expect((await fetch(new URL(BridgePath.PAIR, origin))).status).toBe(405);
    expect((await call({ path: "/code-walkthrough/api/secrets" })).status).toBe(404);
    expect((await call({ path: "/code-walkthrough/api/constructor" })).status).toBe(404);
  });

  it("refuses a body larger than any report", async () => {
    const { call } = await pairedSession(new FakeClient());
    const response = await call({
      path: BridgePath.REPORT,
      init: {
        method: "POST",
        body: "x".repeat(MAX_BODY_BYTES + 10)
      }
    });
    expect(response.status).toBe(413);
  });

  it("answers only for its own host name", async () => {
    const { url } = await startBridge({ client: new FakeClient() });
    const status = await new Promise<number>((resolve, reject) => {
      const outgoing = httpRequest(
        {
          host: "127.0.0.1",
          port: url.port,
          path: BridgePath.PAIR_PAGE,
          headers: {
            host: "localhost:1"
          }
        },
        incoming => {
          incoming.resume();
          resolve(incoming.statusCode ?? 0);
        }
      );
      outgoing.on("error", reject);
      outgoing.end();
    });
    expect(status).toBe(403);
  });

  it("tells a client its session was taken over, and stops answering after detach", async () => {
    const first = new FakeClient();
    const second = new FakeClient();
    const started = await startBridge({ client: first });
    const bridge = started.bridge;
    await bridge.attach({
      client: second,
      run: brand<RunId>("run-2")
    });
    expect(first.detachedCount).toBe(1);
    bridge.detach(second);
    const view = await fetch(new URL(BridgePath.VIEW, started.origin), {
      headers: {
        authorization: "Bearer nope"
      }
    });
    expect(view.status).toBe(401);
  });

  it("listens on loopback only", async () => {
    const { url } = await startBridge({ client: new FakeClient() });
    expect(url.hostname).toBe("127.0.0.1");
  });
});
