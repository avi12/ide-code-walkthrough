import { bytesToBase64 } from "./base64.ts";
import type { Frame } from "./frame.ts";
import {
  type ClipEvent,
  type Endpoint,
  ImageHeader,
  pairResponseSchema,
  PluginPath,
  pluginUrl,
  type Report,
  sessionStateSchema,
  viewSchema
} from "./plugin-api.ts";
import type { Session } from "./session-schema.ts";

/*
 * The worker's calls to the plugin. Every call but the pairing carries the token the pairing
 * handed out; a call that fails or times out comes back as null, never as an exception.
 */

const CALL_TIMEOUT_MS = 2500;
const CLIP_TIMEOUT_MS = 20_000;

function endpointOf(session: Session) {
  return {
    origin: session.origin,
    token: session.token
  } satisfies Endpoint;
}

async function call({
  endpoint,
  path,
  query,
  init = {},
  timeoutMs = CALL_TIMEOUT_MS
}: {
  endpoint: Endpoint;
  path: string;
  query?: Record<string, string>;
  init?: RequestInit;
  timeoutMs?: number;
}) {
  const response = await fetch(
    pluginUrl({
      endpoint,
      path,
      query
    }),
    {
      ...init,
      headers: {
        ...init.headers,
        authorization: `Bearer ${endpoint.token}`
      },
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs)
    }
  ).catch(() => null);
  return response?.ok ? response : null;
}

async function json(response: Response | null) {
  return (response ? response.json().catch(() => null) : null) satisfies unknown;
}

/** Trades the one-time code from the pairing page for the session's token, run and brief. */
export async function pair({ origin, code }: { origin: string; code: string }) {
  const response = await fetch(
    pluginUrl({
      endpoint: {
        origin
      },
      path: PluginPath.PAIR
    }),
    {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({ code }),
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS)
    }
  ).catch(() => null);
  const parsed = pairResponseSchema.safeParse(response?.ok ? await json(response) : null);
  return parsed.success ? parsed.data : null;
}

/** The plugin's side of the session, or null when the plugin cannot be reached. */
export async function fetchSessionState(session: Session) {
  const parsed = sessionStateSchema.safeParse(
    await json(
      await call({
        endpoint: endpointOf(session),
        path: PluginPath.SESSION,
        query: {
          run: session.run
        }
      })
    )
  );
  return parsed.success ? parsed.data : null;
}

export async function fetchView(session: Session) {
  const parsed = viewSchema.safeParse(
    await json(
      await call({
        endpoint: endpointOf(session),
        path: PluginPath.VIEW
      })
    )
  );
  return parsed.success ? parsed.data : null;
}

function dimension({ response, header }: { response: Response; header: string }) {
  const value = Number(response.headers.get(header));
  const isPositiveInteger = Number.isInteger(value) && value > 0;
  return isPositiveInteger ? value : null;
}

/** The picture of the editor around the step, or null when the plugin has none. */
export async function fetchFrame(session: Session) {
  const response = await call({
    endpoint: endpointOf(session),
    path: PluginPath.FRAME
  });
  const width =
    response &&
    dimension({
      response,
      header: ImageHeader.WIDTH
    });
  const height =
    response &&
    dimension({
      response,
      header: ImageHeader.HEIGHT
    });
  if (!response || !width || !height) {
    return null;
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  return {
    base64: bytesToBase64(bytes),
    mimeType: response.headers.get("content-type") ?? "image/jpeg",
    width,
    height
  } satisfies Frame | null;
}

/** The spoken nudge for `event`, as base64 audio. */
export async function fetchClip({ session, event }: { session: Session; event: ClipEvent }) {
  const response = await call({
    endpoint: endpointOf(session),
    path: PluginPath.CLIP,
    query: {
      event
    },
    timeoutMs: CLIP_TIMEOUT_MS
  });
  return response ? bytesToBase64(new Uint8Array(await response.arrayBuffer())) : null;
}

export async function sendReport({ session, report }: { session: Session; report: Report }) {
  await call({
    endpoint: endpointOf(session),
    path: PluginPath.REPORT,
    init: {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        run: session.run,
        ...report
      })
    }
  });
}
