import { readChunks } from "./web-stream.ts";

const DOWNLOAD_TIMEOUT_MS = 30_000;
const NOT_FOUND = 404;

/** The source says it has nothing at that address, unlike a download that failed and may work later. */
export class NotFoundError extends Error {}

/** What is at a public address, asked for without any sign-in; more than `limit` bytes are refused. */
export async function download({ url, limit }: { url: string; limit: number }) {
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (response.status === NOT_FOUND) {
    throw new NotFoundError(`${url} is not there`);
  }

  const isRefused = !response.ok || Number(response.headers.get("content-length") ?? 0) > limit;
  if (isRefused || response.body === null) {
    throw new Error(`${url} answered ${response.status}, or more than ${limit} bytes`);
  }

  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of readChunks(response.body)) {
    size += chunk.byteLength;

    if (size > limit) {
      throw new Error(`${url} is over ${limit} bytes`);
    }

    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
}
