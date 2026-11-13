import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { bridgePort } from "./ids.ts";
import type { BridgePort } from "./ids.ts";
import { BRIDGE_HOST, HttpStatus, MAX_BODY_BYTES } from "./protocol.ts";
import type { BridgeRequest, BridgeResponse } from "./protocol.ts";
import { parseQuery, statusResponse } from "./router.ts";
import type { BridgeRouter } from "./router.ts";

/** A body this far past the limit is cut off at the socket instead of read to its end. */
const DROP_FACTOR = 8;
const INTERNAL_ERROR = 500;

type BodyRead =
  | {
      readonly kind: "body";
      readonly text: string;
    }
  | { readonly kind: "too-large" };

function readBody(incoming: IncomingMessage) {
  return new Promise<BodyRead>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    incoming.on("data", (chunk: Buffer) => {
      size += chunk.length;

      if (size <= MAX_BODY_BYTES) {
        chunks.push(chunk);
      } else if (size > MAX_BODY_BYTES * DROP_FACTOR) {
        incoming.destroy();
      }
    });
    incoming.on("end", () => {
      resolve(
        size > MAX_BODY_BYTES
          ? { kind: "too-large" }
          : {
              kind: "body",
              text: Buffer.concat(chunks).toString("utf8")
            }
      );
    });
    incoming.on("error", reject);
    incoming.on("close", () => {
      resolve({ kind: "too-large" });
    });
  });
}

function requestOf({ incoming, body }: { incoming: IncomingMessage; body: string }) {
  const target = incoming.url ?? "/";
  const queryStart = target.indexOf("?");
  return {
    method: incoming.method ?? "GET",
    path: queryStart === -1 ? target : target.slice(0, queryStart),
    query: parseQuery(queryStart === -1 ? undefined : target.slice(queryStart + 1)),
    authorization: incoming.headers.authorization,
    host: incoming.headers.host,
    body
  } satisfies BridgeRequest;
}

function write({ outgoing, response }: { outgoing: ServerResponse; response: BridgeResponse }) {
  const headers: Record<string, string | number> = {
    ...response.headers,
    "Content-Length": response.body.length
  };
  if (response.contentType !== undefined) {
    headers["Content-Type"] = response.contentType;
  }

  outgoing.writeHead(response.status, headers);
  outgoing.end(response.body);
}

/** The bridge's HTTP server: node:http bound to 127.0.0.1 only, on a free port. Every request goes to the router. */
export interface BridgeServer {
  readonly port: BridgePort;
  stop(): Promise<void>;
}

export async function startBridgeServer(options: {
  readonly routerFor: (port: BridgePort) => BridgeRouter;
  readonly onError?: (error: unknown) => void;
}) {
  const onError = options.onError ?? (() => undefined);
  const bridge: { router: BridgeRouter | undefined } = { router: undefined };
  const server: Server = createServer((incoming, outgoing) => {
    void (async () => {
      try {
        const read = await readBody(incoming);
        const active = bridge.router;
        if (active === undefined || read.kind === "too-large") {
          write({
            outgoing,
            response: statusResponse(read.kind === "too-large" ? HttpStatus.PAYLOAD_TOO_LARGE : HttpStatus.UNAVAILABLE)
          });
          return;
        }

        write({
          outgoing,
          response: await active.route(
            requestOf({
              incoming,
              body: read.text
            })
          )
        });
      } catch (error) {
        onError(error);

        if (!outgoing.headersSent) {
          write({
            outgoing,
            response: statusResponse(INTERNAL_ERROR)
          });
        }
      }
    })();
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(
      {
        host: BRIDGE_HOST,
        port: 0
      },
      () => {
        server.off("error", reject);
        resolve();
      }
    );
  });
  const address: AddressInfo | string | null = server.address();
  const port = typeof address === "object" && address !== null ? bridgePort(address.port) : undefined;
  if (port === undefined) {
    server.close();
    throw new Error("The bridge server did not get a port");
  }

  bridge.router = options.routerFor(port);
  return {
    port,
    stop: () =>
      new Promise<void>(resolve => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      })
  } satisfies BridgeServer;
}
