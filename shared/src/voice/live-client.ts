import type { ClientMessage } from "./live-messages.ts";
// A Gemini Live session over the official BidiGenerateContent WebSocket with the user's own API key, ported from the
// reference client's session.ts. On goAway it opens a second connection with the latest resumption handle and
// switches over once that one is set up, so the conversation carries on. The socket itself is injected.
import { socketUrl } from "./live-types.ts";
import type { GeminiApiKey, ResumeHandle } from "./live-types.ts";
import { parseServerMessage } from "./server-messages.ts";
import type { ServerEvent } from "./server-messages.ts";

export type LiveConnection = "connecting" | "ready" | "reconnecting";

/** Why the session ended; `isSetupRejected` when the server closed before accepting the setup (key, model, quota). */
export interface LiveClosure {
  readonly reason: string;
  readonly isSetupRejected: boolean;
}

/** What the session hears. */
export interface LiveEvents {
  onConnection(connection: LiveConnection): void;
  /** Every event except the ones the client handles itself (setup, resumption, goAway). */
  onEvent(event: ServerEvent): void;
  onClosed(closure: LiveClosure): void;
}

export interface SocketHandlers {
  onOpen(): void;
  onMessage(text: string): void;
  onClose(code: number, reason: string): void;
  onError(reason: string): void;
}

export interface LiveSocket {
  send(text: string): void;
  close(): void;
}

export type SocketOpener = (connection: { url: string; handlers: SocketHandlers }) => LiveSocket;

export interface LiveClientParts {
  readonly apiKey: GeminiApiKey;
  readonly setup: (handle: ResumeHandle | undefined) => ClientMessage;
  readonly events: LiveEvents;
  readonly open: SocketOpener;
  readonly connectTimeoutMs: number;
}

const SESSION_ENDED = "The session ended";

/** One connection: its socket once open, and whether the server accepted its setup. */
interface Link {
  socket: LiveSocket | undefined;
  wasSetUp: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
}

function closeLink(link: Link) {
  clearTimeout(link.timer);
  link.socket?.close();
}

export class LiveClient {
  readonly #parts: LiveClientParts;
  #active: Link | undefined;
  #resuming: Link | undefined;
  #resumeHandle: ResumeHandle | undefined;
  #isReady = false;
  #isStopped = false;

  constructor(parts: LiveClientParts) {
    this.#parts = parts;
  }

  start() {
    this.#parts.events.onConnection("connecting");
    const link: Link = {
      socket: undefined,
      wasSetUp: false,
      timer: undefined
    };
    this.#active = link;
    this.#open(link);
  }

  /** Sends on the live connection once it is set up; dropped before that and after `close`, as in the reference. */
  send(message: ClientMessage) {
    const socket = this.#isReady && !this.#isStopped ? this.#active?.socket : undefined;
    if (socket === undefined) {
      return;
    }

    try {
      socket.send(message);
    } catch (error) {
      if (error instanceof Error) {
        this.#finish({
          link: undefined,
          reason: `Couldn't send to Gemini: ${error.message}`
        });
        return;
      }

      throw error;
    }
  }

  close() {
    this.#isStopped = true;
    this.#isReady = false;
    this.#closeAll();
  }

  #closeAll() {
    const links = [this.#active, this.#resuming].filter(link => link !== undefined);
    this.#active = undefined;
    this.#resuming = undefined;
    for (const item of links) {
      closeLink(item);
    }
    return links;
  }

  #open(link: Link) {
    link.timer = setTimeout(() => {
      this.#onLinkClosed({
        link,
        reason: "Timed out connecting to the Gemini Live API"
      });
    }, this.#parts.connectTimeoutMs);
    link.socket = this.#parts.open({
      url: socketUrl(this.#parts.apiKey),
      handlers: {
        onOpen: () => {
          clearTimeout(link.timer);
          link.socket?.send(this.#parts.setup(this.#resumeHandle));
        },
        onMessage: text => {
          if (!this.#isStopped) {
            for (const event of parseServerMessage(text)) {
              this.#handle({
                link,
                event
              });
            }
          }
        },
        onClose: (code, reason) => {
          this.#onLinkClosed({
            link,
            reason: reason === "" ? `${SESSION_ENDED} (code ${code})` : reason
          });
        },
        onError: reason => {
          this.#onLinkClosed({
            link,
            reason: `The Gemini connection failed: ${reason}`
          });
        }
      }
    });
  }

  #handle({ link, event }: { link: Link; event: ServerEvent }) {
    switch (event.kind) {
      case "setupComplete":
        this.#promote(link);
        return;
      case "resumable":
        this.#resumeHandle = event.handle;
        return;
      case "goAway":
        this.#resume();
        return;
      default:
        this.#parts.events.onEvent(event);
    }
  }

  /** A connection is set up: it becomes the live one, replacing the one it resumes. */
  #promote(link: Link) {
    link.wasSetUp = true;

    if (this.#isStopped) {
      return;
    }

    const isResumption = link === this.#resuming;
    const previous = isResumption ? this.#active : undefined;
    if (isResumption) {
      this.#active = link;
      this.#resuming = undefined;
    }

    this.#isReady = true;

    if (previous !== undefined) {
      closeLink(previous);
    }

    this.#parts.events.onConnection("ready");
  }

  #resume() {
    if (this.#resuming !== undefined || this.#isStopped) {
      return;
    }

    const link: Link = {
      socket: undefined,
      wasSetUp: false,
      timer: undefined
    };
    this.#resuming = link;
    this.#parts.events.onConnection("reconnecting");
    this.#open(link);
  }

  /** A connection ended: the session ends with it, unless it was an old one already replaced. */
  #onLinkClosed({ link, reason }: { link: Link; reason: string }) {
    const text = reason === "" ? SESSION_ENDED : reason;
    if (link === this.#resuming) {
      this.#finish({
        link,
        reason: `Reconnect failed: ${text}`
      });
      return;
    }

    const isActiveAlone = link === this.#active && this.#resuming === undefined;
    if (isActiveAlone) {
      this.#finish({
        link,
        reason: text
      });
    }
  }

  #finish({ link, reason }: { link: Link | undefined; reason: string }) {
    if (this.#isStopped) {
      return;
    }

    this.#isStopped = true;
    this.#isReady = false;
    this.#closeAll();
    this.#parts.events.onClosed({
      reason,
      isSetupRejected: link?.wasSetUp === false
    });
  }
}
