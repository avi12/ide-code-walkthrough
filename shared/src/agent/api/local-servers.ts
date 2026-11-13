import type { BaseUrl } from "./api-types.ts";
import { HTTP_TIMEOUTS_MS, send } from "./http.ts";

/** Reaches `host:port` within `timeoutMs`; false when nothing answers. */
export type PortProbe = (target: { host: string; port: number; timeoutMs: number }) => Promise<boolean>;

/**
 * Any HTTP answer (even an error status) means a server listens; a refused or timed-out connection means none.
 * `fetch` has no raw TCP connect, so this also runs where only `fetch` exists.
 */
export async function httpPortProbe({ host, port, timeoutMs }: Parameters<PortProbe>[0]) {
  const outcome = await send({
    url: `http://${host}:${port}/`,
    method: "GET",
    headers: {},
    timeoutMs
  });
  return outcome.kind === "response";
}

/** Whether a local model server is running, by one quick probe of its address's host and port. */
export async function isLocalServerReachable({
  baseUrl,
  probe = httpPortProbe
}: {
  baseUrl: BaseUrl;
  probe?: PortProbe;
}) {
  const url = new URL(baseUrl);
  const defaultPort = url.protocol === "https:" ? 443 : 80;
  const port = url.port === "" ? defaultPort : Number(url.port);
  return probe({
    host: url.hostname,
    port,
    timeoutMs: HTTP_TIMEOUTS_MS.portProbe
  });
}
