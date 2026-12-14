import { createServer } from "node:http";
import type { IncomingHttpHeaders } from "node:http";

import { modelId } from "@/shared/src/walkthrough/index.ts";

import { apiKeyOrUndefined, baseUrl } from "./api-types.ts";

interface SeenRequest {
  readonly method: string;
  readonly path: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

export interface Canned {
  readonly status: number;
  readonly body: string;
}

/** A local HTTP server on 127.0.0.1 that answers each path with a canned reply and remembers what it was sent. */
export async function startFakeServer(replies: Readonly<Record<string, Canned>>) {
  const seen: SeenRequest[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const path = new URL(request.url ?? "/", "http://localhost").pathname;
      seen.push({
        method: request.method ?? "",
        path,
        headers: request.headers,
        body: Buffer.concat(chunks).toString("utf8")
      });
      const canned = replies[path] ?? {
        status: 404,
        body: "{}"
      };
      response.writeHead(canned.status, { "content-type": "application/json" });
      response.end(canned.body);
    });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The fake server has no port");
  }

  const origin = `http://127.0.0.1:${address.port}`;
  return {
    origin,
    seen: seen satisfies readonly SeenRequest[],
    baseUrl: baseUrl(`${origin}/v1`),
    async close() {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  };
}

/** A started fake server. */
export type FakeServer = Awaited<ReturnType<typeof startFakeServer>>;

export async function withServer<T>({
  replies,
  body
}: {
  replies: Readonly<Record<string, Canned>>;
  body: (server: FakeServer) => Promise<T>;
}) {
  const server = await startFakeServer(replies);
  try {
    return await body(server);
  } finally {
    await server.close();
  }
}

/** An address nothing listens on: a server that was started and stopped. */
export async function closedBaseUrl() {
  return withServer({
    replies: {},
    body: async server => server.baseUrl
  });
}

export function testKey(text: string) {
  const key = apiKeyOrUndefined(text);
  if (key === undefined) {
    throw new Error("bad test key");
  }

  return key;
}

export function testModel(text: string) {
  const model = modelId(text);
  if (model === undefined) {
    throw new Error("bad test model");
  }

  return model;
}
