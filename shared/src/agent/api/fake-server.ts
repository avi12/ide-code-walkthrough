import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server } from "node:http";
import { modelId } from "@/shared/src/walkthrough/index.ts";
import type { ModelId } from "@/shared/src/model.ts";
import type { ApiKey, BaseUrl } from "./api-types.ts";
import { apiKeyOrUndefined, baseUrl } from "./api-types.ts";

export interface SeenRequest {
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
export class FakeServer {
  private constructor(
    private readonly server: Server,
    readonly origin: string,
    readonly seen: readonly SeenRequest[]
  ) {}

  static async start(replies: Readonly<Record<string, Canned>>): Promise<FakeServer> {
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
        const canned = replies[path] ?? { status: 404, body: "{}" };
        response.writeHead(canned.status, { "content-type": "application/json" });
        response.end(canned.body);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("The fake server has no port");
    }
    return new FakeServer(server, `http://127.0.0.1:${address.port}`, seen);
  }

  get baseUrl(): BaseUrl {
    return baseUrl(`${this.origin}/v1`);
  }

  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}

export async function withServer<T>(
  replies: Readonly<Record<string, Canned>>,
  body: (server: FakeServer) => Promise<T>
): Promise<T> {
  const server = await FakeServer.start(replies);
  try {
    return await body(server);
  } finally {
    await server.close();
  }
}

/** An address nothing listens on: a server that was started and stopped. */
export async function closedBaseUrl(): Promise<BaseUrl> {
  return withServer({}, async (server) => server.baseUrl);
}

export function testKey(text: string): ApiKey {
  const key = apiKeyOrUndefined(text);
  if (key === undefined) {
    throw new Error("bad test key");
  }
  return key;
}

export function testModel(text: string): ModelId {
  const model = modelId(text);
  if (model === undefined) {
    throw new Error("bad test model");
  }
  return model;
}
