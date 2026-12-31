import { createServer } from "node:http";
import type { IncomingMessage, RequestListener } from "node:http";
import { text } from "node:stream/consumers";
import { gzipSync } from "node:zlib";

import { afterEach, describe, expect, it } from "vitest";

import { fetchWithLongHeaders } from "./long-header-fetch.ts";

const LONG_HEADER = "x".repeat(30_000);

describe("a fetch with room for long headers", () => {
  const closers: (() => void)[] = [];
  afterEach(() => {
    for (const close of closers.splice(0)) {
      close();
    }
  });

  async function serve(answer: RequestListener) {
    const server = createServer(answer);
    await new Promise<void>(resolve => {
      server.listen(0, "127.0.0.1", resolve);
    });
    closers.push(() => server.close());
    const address = server.address();
    const port = typeof address === "object" ? address?.port : undefined;
    return `http://127.0.0.1:${port}/page`;
  }

  it("reads an answer whose headers are longer than Node takes, zipped or not", async () => {
    const url = await serve((_request, response) => {
      response.setHeader("content-security-policy", LONG_HEADER);
      response.setHeader("content-encoding", "gzip");
      response.end(gzipSync("the page"));
    });
    const response = await fetchWithLongHeaders(url);
    expect(response.ok).toBe(true);
    expect(response.headers.get("content-security-policy")).toBe(LONG_HEADER);
    expect(await response.text()).toBe("the page");
  });

  it("sends what it is given, and no cookie of its own", async () => {
    const asked: Pick<IncomingMessage, "method" | "headers">[] = [];
    const bodies: string[] = [];
    const url = await serve(async (request, response) => {
      asked.push(request);
      bodies.push(await text(request));
      response.setHeader("set-cookie", ["one=1", "two=2"]);
      response.end("ok");
    });
    const first = await fetchWithLongHeaders(url);
    expect(first.headers.getSetCookie()).toEqual(["one=1", "two=2"]);
    await fetchWithLongHeaders(url);
    await fetchWithLongHeaders(new URL(url), {
      method: "POST",
      headers: {
        Cookie: "mine=1",
        Origin: "https://gemini.google.com"
      },
      body: new URLSearchParams({ question: "one two" })
    });
    expect(asked.map(({ headers }) => headers.cookie)).toEqual([undefined, undefined, "mine=1"]);
    expect(asked.at(-1)?.method).toBe("POST");
    expect(asked.at(-1)?.headers.origin).toBe("https://gemini.google.com");
    expect(asked.at(-1)?.headers["content-type"]).toContain("application/x-www-form-urlencoded");
    expect(bodies.at(-1)).toBe("question=one+two");
  });

  it("gives a redirect as the answer", async () => {
    const url = await serve((_request, response) => {
      response.writeHead(302, { location: "/elsewhere" });
      response.end();
    });
    const response = await fetchWithLongHeaders(url);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/elsewhere");
  });

  it("stops when it is told to", async () => {
    const url = await serve(() => {});
    await expect(fetchWithLongHeaders(url, { signal: AbortSignal.timeout(50) })).rejects.toThrow();
  });
});
