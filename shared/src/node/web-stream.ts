/**
 * The chunks of a fetch body, read through its reader: the DOM library's `ReadableStream` type has no async iterator,
 * so a plugin whose sources are checked with both libraries reads a body through this one helper.
 *
 * ```ts
 * for await (const chunk of readChunks(response.body)) chunks.push(chunk);
 * ```
 * @yields Each chunk of the body, in order.
 */
export async function* readChunks(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  try {
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      yield read.value;
    }
  } finally {
    reader.releaseLock();
  }
}
