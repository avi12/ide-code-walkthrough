import { validateJson, violationSummary } from "@/shared/src/walkthrough/schemas.ts";
import type { SchemaName } from "@/shared/src/walkthrough/schemas.ts";

import { captionLineId, isAuthorized, runId } from "./ids.ts";
import type { BridgePort, BridgeToken, RunId } from "./ids.ts";
import { pairPageHtml } from "./pair-page.ts";
import {
  BRIDGE_HOST,
  BridgePath,
  clipEventOf,
  HttpStatus,
  IMAGE_HEIGHT_HEADER,
  IMAGE_WIDTH_HEADER,
  liveStateOf,
  speakerOf
} from "./protocol.ts";
import type {
  BridgeHandler,
  BridgeReport,
  BridgeRequest,
  BridgeResponse,
  GlicView,
  Pairing,
  SessionState
} from "./protocol.ts";

const MAX_TEXT_CHARS = 4000;
const NO_STORE: Readonly<Record<string, string>> = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff"
};

/** The pairing page loads nothing and sends no referrer, so its address (with the code) goes nowhere. */
const PAGE_HEADERS: Readonly<Record<string, string>> = {
  ...NO_STORE,
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
  "Referrer-Policy": "no-referrer"
};

const EMPTY = new Uint8Array(0);
const encoder = new TextEncoder();

export function statusResponse(status: number) {
  return {
    status,
    contentType: undefined,
    body: EMPTY,
    headers: NO_STORE
  } satisfies BridgeResponse;
}

function jsonResponse(value: unknown) {
  return {
    status: HttpStatus.OK,
    contentType: "application/json; charset=utf-8",
    body: encoder.encode(JSON.stringify(value)),
    headers: NO_STORE
  } satisfies BridgeResponse;
}

function htmlResponse(text: string) {
  return {
    status: HttpStatus.OK,
    contentType: "text/html; charset=utf-8",
    body: encoder.encode(text),
    headers: PAGE_HEADERS
  } satisfies BridgeResponse;
}

export function pairingJson(pairing: Pairing) {
  return {
    token: pairing.token,
    run: pairing.run,
    title: pairing.title,
    brief: pairing.brief
  };
}

export function sessionJson(state: SessionState) {
  return {
    isWanted: state.isWanted,
    viewId: state.viewId,
    title: state.title,
    announcement:
      state.announcement === undefined
        ? null
        : {
            id: state.announcement.id,
            event: state.announcement.event
          }
  };
}

export function viewJson(view: GlicView) {
  return {
    viewId: view.id,
    title: view.title,
    blocks: view.blocks.map(block => ({
      kind: block.kind,
      text: block.text
    }))
  };
}

/** `a=1&b=x%20y` as a map; the first value of a repeated name wins and a malformed escape such as `%zz` skips the part. */
export function parseQuery(raw: string | undefined) {
  const query = new Map<string, string>();
  for (const part of (raw ?? "").split("&")) {
    if (part === "") {
      continue;
    }

    const separator = part.indexOf("=");
    const rawName = separator === -1 ? part : part.slice(0, separator);
    const rawValue = separator === -1 ? "" : part.slice(separator + 1);
    try {
      const name = decodeURIComponent(rawName.replaceAll("+", " "));
      const value = decodeURIComponent(rawValue.replaceAll("+", " "));
      if (!query.has(name)) {
        query.set(name, value);
      }
    } catch (error) {
      if (!(error instanceof URIError)) {
        throw error;
      }
    }
  }
  return query;
}

function asObject(value: unknown) {
  return (
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined
  ) satisfies Readonly<Record<string, unknown>> | undefined;
}

/** The body as an object once it matches the schema; otherwise undefined and the reason goes to `onInvalid`. */
function validObject({
  name,
  body,
  onInvalid
}: {
  name: SchemaName;
  body: string;
  onInvalid: (reason: string) => void;
}) {
  const result = validateJson({
    name,
    json: body
  });
  if (result.kind === "invalid") {
    onInvalid(`${name}: ${violationSummary({ errors: result.errors })}`);
    return undefined;
  }

  return asObject(JSON.parse(body));
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

/** The run a report belongs to and the report; undefined for anything that breaks the schema. */
export function parseReport({
  body,
  onInvalid = () => undefined
}: {
  body: string;
  onInvalid?: (reason: string) => void;
}) {
  const json = validObject({
    name: "bridge-report-request",
    body,
    onInvalid
  });
  const run = runId(text(json?.["run"]));
  if (json === undefined || run === undefined) {
    return undefined;
  }

  switch (json["kind"]) {
    case "state": {
      const state = liveStateOf(text(json["state"]));
      return (
        state === undefined
          ? undefined
          : {
              run,
              report: {
                kind: "state",
                state,
                detail: text(json["detail"]).slice(0, MAX_TEXT_CHARS)
              }
            }
      ) satisfies
        | {
            readonly run: RunId;
            readonly report: BridgeReport;
          }
        | undefined;
    }
    case "caption": {
      const line = captionLineId(text(json["line"]));
      const speaker = speakerOf(text(json["speaker"]));
      if (line === undefined || speaker === undefined) {
        return undefined;
      }

      const report: BridgeReport = {
        kind: "caption",
        line,
        speaker,
        text: text(json["text"]).slice(0, MAX_TEXT_CHARS),
        isFinal: json["isFinal"] === true
      };
      return {
        run,
        report
      } satisfies
        | {
            readonly run: RunId;
            readonly report: BridgeReport;
          }
        | undefined;
    }
    default:
      return {
        run,
        report: {
          kind: "closed"
        }
      } satisfies
        | {
            readonly run: RunId;
            readonly report: BridgeReport;
          }
        | undefined;
  }
}

type Answer = () => Promise<BridgeResponse> | BridgeResponse;

/** Checks the host and the token, then hands each call to the handler. Pure apart from what the handler does. */
export class BridgeRouter {
  readonly #expectedHost: string;
  readonly #token: BridgeToken;
  readonly #handler: BridgeHandler;
  readonly #onInvalid: (reason: string) => void;

  constructor(options: {
    readonly port: BridgePort;
    readonly token: BridgeToken;
    readonly handler: BridgeHandler;
    readonly onInvalid?: (reason: string) => void;
  }) {
    this.#expectedHost = `${BRIDGE_HOST}:${options.port}`;
    this.#token = options.token;
    this.#handler = options.handler;
    this.#onInvalid = options.onInvalid ?? (() => undefined);
  }

  async route(request: BridgeRequest) {
    if (request.host !== this.#expectedHost) {
      return statusResponse(HttpStatus.FORBIDDEN);
    }

    switch (request.path) {
      case BridgePath.PAIR_PAGE:
        return this.#onlyFor({
          request,
          method: "GET",
          answer: () => htmlResponse(pairPageHtml())
        });
      case BridgePath.PAIR:
        return this.#onlyFor({
          request,
          method: "POST",
          answer: () => this.#pair(request.body)
        });
      default:
        return this.#authorized(request);
    }
  }

  async #authorized(request: BridgeRequest) {
    const routes: Readonly<Record<string, readonly [string, Answer]>> = {
      [BridgePath.SESSION]: ["GET", () => this.#session(request)],
      [BridgePath.VIEW]: ["GET", async () => jsonResponse(viewJson(await this.#handler.view()))],
      [BridgePath.FRAME]: ["GET", () => this.#picture()],
      [BridgePath.CLIP]: ["GET", () => this.#nudge(request)],
      [BridgePath.REPORT]: ["POST", () => this.#report(request.body)]
    };
    const route = Object.hasOwn(routes, request.path) ? routes[request.path] : undefined;
    if (route === undefined) {
      return statusResponse(HttpStatus.NOT_FOUND);
    }

    if (
      !isAuthorized({
        token: this.#token,
        authorization: request.authorization
      })
    ) {
      return statusResponse(HttpStatus.UNAUTHORIZED);
    }

    return this.#onlyFor({
      request,
      method: route[0],
      answer: route[1]
    });
  }

  async #onlyFor({ request, method, answer }: { request: BridgeRequest; method: string; answer: Answer }) {
    return request.method === method ? answer() : statusResponse(HttpStatus.METHOD_NOT_ALLOWED);
  }

  async #pair(body: string) {
    const request = validObject({
      name: "bridge-pair-request",
      body,
      onInvalid: this.#onInvalid
    });
    const code = request?.["code"];
    if (typeof code !== "string") {
      return statusResponse(HttpStatus.BAD_REQUEST);
    }

    const pairing = await this.#handler.pair(code);
    return (
      pairing === undefined ? statusResponse(HttpStatus.FORBIDDEN) : jsonResponse(pairingJson(pairing))
    ) satisfies BridgeResponse;
  }

  async #session(request: BridgeRequest) {
    const run = runId(request.query.get("run") ?? "");
    return (
      run === undefined
        ? statusResponse(HttpStatus.BAD_REQUEST)
        : jsonResponse(sessionJson(await this.#handler.session(run)))
    ) satisfies BridgeResponse;
  }

  async #picture() {
    const picture = await this.#handler.picture();
    if (picture === undefined) {
      return statusResponse(HttpStatus.NO_CONTENT);
    }

    return {
      status: HttpStatus.OK,
      contentType: picture.mimeType,
      body: picture.bytes,
      headers: {
        ...NO_STORE,
        [IMAGE_WIDTH_HEADER]: String(picture.width),
        [IMAGE_HEIGHT_HEADER]: String(picture.height)
      }
    } satisfies BridgeResponse;
  }

  async #nudge(request: BridgeRequest) {
    const event = clipEventOf(request.query.get("event"));
    if (event === undefined) {
      return statusResponse(HttpStatus.BAD_REQUEST);
    }

    const audio = await this.#handler.nudge(event);
    return (
      audio === undefined
        ? statusResponse(HttpStatus.UNAVAILABLE)
        : {
            status: HttpStatus.OK,
            contentType: "audio/mpeg",
            body: audio,
            headers: NO_STORE
          }
    ) satisfies BridgeResponse;
  }

  #report(body: string) {
    const parsed = parseReport({
      body,
      onInvalid: this.#onInvalid
    });
    if (parsed === undefined) {
      return statusResponse(HttpStatus.BAD_REQUEST);
    }

    this.#handler.report(parsed.run, parsed.report);
    return statusResponse(HttpStatus.NO_CONTENT);
  }
}
