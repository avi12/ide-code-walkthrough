// One HTTP exchange over the global `fetch`, as a value: no throw for a status, a timeout or a closed port.

export const HTTP_STATUS = {
  OK: 200,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  TOO_MANY_REQUESTS: 429,
  OVERLOADED: 529
} as const;

export const HTTP_TIMEOUTS_MS = {
  chatReply: 5 * 60_000,
  discovery: 1_500,
  portProbe: 300
} as const;

export type HttpOutcome =
  | {
      readonly kind: "response";
      readonly status: number;
      readonly body: string;
    }
  | { readonly kind: "timeout" }
  | { readonly kind: "cancelled" }
  | { readonly kind: "unreachable" };

export interface HttpRequestSpec {
  readonly url: string;
  readonly method: "GET" | "POST";
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
}

export async function send(spec: HttpRequestSpec) {
  const timeout = AbortSignal.timeout(spec.timeoutMs);
  const signal = spec.signal === undefined ? timeout : AbortSignal.any([spec.signal, timeout]);
  try {
    const init: RequestInit = {
      method: spec.method,
      headers: spec.headers,
      signal
    };
    const response = await fetch(
      spec.url,
      spec.body === undefined
        ? init
        : {
            ...init,
            body: spec.body
          }
    );
    return {
      kind: "response",
      status: response.status,
      body: await response.text()
    } satisfies HttpOutcome;
  } catch {
    if (spec.signal?.aborted === true) {
      return { kind: "cancelled" } satisfies HttpOutcome;
    }

    return (timeout.aborted ? { kind: "timeout" } : { kind: "unreachable" }) satisfies HttpOutcome;
  }
}
