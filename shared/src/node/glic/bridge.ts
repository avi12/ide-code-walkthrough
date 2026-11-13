import { codeMatches, newBridgeToken, newPairingCode } from "./ids.ts";
import type { BridgeToken, PairingCode, RunId } from "./ids.ts";
import { pairPageUrl } from "./protocol.ts";
import type { BridgeHandler, BridgeReport, ClipEvent, GlicView, Pairing, Picture, SessionState } from "./protocol.ts";
import { BridgeRouter } from "./router.ts";
import { startBridgeServer } from "./server.ts";
import type { BridgeServer } from "./server.ts";
import { BASE_TITLE, buildView, EMPTY_VIEW_SNAPSHOT } from "./view.ts";

/** The shared tab's title and the brief, for the pairing. */
export interface PairingDetails {
  readonly title: string;
  readonly brief: string;
}

/** A window's subscription engine as the bridge sees it. */
export interface GlicClient {
  /** What the pairing hands the extension for `run`; undefined when that run is no longer current. */
  pairingFor(run: RunId): PairingDetails | undefined;
  session(): Promise<SessionState>;
  view(): Promise<GlicView>;
  picture(): Promise<Picture | undefined>;
  nudge(event: ClipEvent): Promise<Uint8Array | undefined>;
  report(run: RunId, report: BridgeReport): void;
  /** Another session took the Gemini window over. */
  detached(): void;
}

export type BridgeStart =
  /** Open `url` in the browser: the extension pairs from there. */
  | {
      readonly kind: "ready";
      readonly url: string;
    }
  | {
      readonly kind: "failed";
      readonly reason: string;
    };

interface Attachment {
  readonly client: GlicClient;
  readonly run: RunId;
  code: PairingCode | undefined;
}

const NOT_WANTED: SessionState = {
  isWanted: false,
  viewId: "",
  title: BASE_TITLE,
  announcement: undefined
};

/**
 * The one localhost endpoint of this extension host, started on the first voice session; only one session is
 * attached at a time (there is one Gemini window). Holds the per-run token in memory only.
 */
export class GlicBridge {
  readonly #token: BridgeToken = newBridgeToken();
  readonly #onError: (error: unknown) => void;
  #server: Promise<BridgeServer> | undefined;
  #attached: Attachment | undefined;

  constructor(onError: (error: unknown) => void = () => undefined) {
    this.#onError = onError;
  }

  /** Makes `client`'s session `run` the attached one, starting the server if needed. */
  async attach(client: GlicClient, run: RunId): Promise<BridgeStart> {
    let server: BridgeServer;
    try {
      server = await this.#running();
    } catch (error) {
      this.#server = undefined;
      this.#onError(error);
      const reason = error instanceof Error ? error.message : String(error);
      return {
        kind: "failed",
        reason: `Could not listen on 127.0.0.1: ${reason}`
      };
    }
    const code = newPairingCode();
    const previous = this.#attached;
    this.#attached = {
      client,
      run,
      code
    };

    if (previous !== undefined && previous.client !== client) {
      previous.client.detached();
    }

    return {
      kind: "ready",
      url: pairPageUrl(server.port, code)
    };
  }

  detach(client: GlicClient): void {
    if (this.#attached?.client === client) {
      this.#attached = undefined;
    }
  }

  async dispose(): Promise<void> {
    this.#attached = undefined;
    const running = this.#server;
    this.#server = undefined;
    await (await running?.catch(() => undefined))?.stop();
  }

  #running(): Promise<BridgeServer> {
    this.#server ??= startBridgeServer({
      routerFor: port =>
        new BridgeRouter({
          port,
          token: this.#token,
          handler: this.#handler,
          onInvalid: this.#onError
        }),
      onError: this.#onError
    });
    return this.#server;
  }

  #clientOf(run: RunId): GlicClient | undefined {
    return this.#attached?.run === run ? this.#attached.client : undefined;
  }

  readonly #handler: BridgeHandler = {
    pair: code => {
      const current = this.#attached;
      if (current?.code === undefined || !codeMatches(current.code, code)) {
        return Promise.resolve(undefined);
      }

      current.code = undefined;
      const details = current.client.pairingFor(current.run);
      const pairing: Pairing | undefined =
        details === undefined
          ? undefined
          : {
              token: this.#token,
              run: current.run,
              ...details
            };
      return Promise.resolve(pairing);
    },
    session: run => this.#clientOf(run)?.session() ?? Promise.resolve(NOT_WANTED),
    view: () => this.#attached?.client.view() ?? Promise.resolve(buildView(EMPTY_VIEW_SNAPSHOT, undefined)),
    picture: () => this.#attached?.client.picture() ?? Promise.resolve(undefined),
    nudge: event => this.#attached?.client.nudge(event) ?? Promise.resolve(undefined),
    report: (run, report) => {
      this.#clientOf(run)?.report(run, report);
    }
  };
}
