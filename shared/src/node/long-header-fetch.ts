// A `fetch` for a site that answers with more headers than Node's own takes. Below Node 26 that one stops at 16 KB, which
// cannot be raised from code; Gemini's page sends 27 KB, most of it the rules for what the page may load
import http from "node:http";
import type { IncomingMessage } from "node:http";
import https from "node:https";
import { buffer } from "node:stream/consumers";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";

const MAX_HEADER_BYTES = 131_072;
const GZIP = "gzip";
const unzip = promisify(gunzip);

async function open(request: Request) {
  const body = Buffer.from(await request.arrayBuffer());
  const { request: ask } = request.url.startsWith("https:") ? https : http;
  return new Promise<IncomingMessage>((resolve, reject) => {
    ask(request.url, {
      method: request.method,
      headers: {
        ...Object.fromEntries(request.headers),
        "accept-encoding": GZIP
      },
      maxHeaderSize: MAX_HEADER_BYTES,
      signal: request.signal
    })
      .on("response", resolve)
      .on("error", reject)
      .end(body);
  });
}

function headersOf(answer: IncomingMessage) {
  const headers = new Headers();
  for (const [name, values = []] of Object.entries(answer.headersDistinct)) {
    for (const value of values) {
      headers.append(name, value);
    }
  }
  return headers;
}

/** Asks as `fetch` does, but reads the whole answer first and follows no redirect: that is an answer too. */
export async function fetchWithLongHeaders(...asked: Parameters<typeof fetch>) {
  const answer = await open(new Request(...asked));
  const received = await buffer(answer);
  const isZipped = answer.headers["content-encoding"] === GZIP;
  const body = isZipped ? await unzip(received) : received;
  return new Response(body.byteLength === 0 ? null : new Uint8Array(body), {
    status: answer.statusCode ?? 0,
    headers: headersOf(answer)
  });
}
