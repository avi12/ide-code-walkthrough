import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import type { CoreHost } from "@ide-code-walkthrough/shared/host";
import type { HostPorts } from "@ide-code-walkthrough/shared/host";
import { setLocale } from "@ide-code-walkthrough/shared/i18n";
import { parseWebviewMessage } from "@ide-code-walkthrough/shared/protocol";

import { pageSchema, rootSchema, selectionSchema } from "@/shared/src/walkthrough/contracts/visual-studio.ts";
import type { Page } from "@/shared/src/walkthrough/contracts/visual-studio.ts";
import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { commandOf } from "@/visualstudio/host/src/host/commands.ts";
import { prefillOf } from "@/visualstudio/host/src/host/prefill.ts";
import { answerRequest } from "@/visualstudio/host/src/host/requests.ts";
import { visualStudioPorts } from "@/visualstudio/host/src/host/visual-studio-ports.ts";
import type { HostLocations } from "@/visualstudio/host/src/host/visual-studio-ports.ts";
import {
  INCOMING_NOTIFICATIONS,
  isIncomingNotification,
  isIncomingRequest,
  OUTGOING_NOTIFICATIONS,
  textParam
} from "@/visualstudio/host/src/rpc/protocol.ts";
import type { IncomingNotification, IncomingRequest } from "@/visualstudio/host/src/rpc/protocol.ts";
import type { Log, MessageHandler, RpcChannel } from "@/visualstudio/host/src/rpc/rpc-channel.ts";

const NOT_STARTED = "The host has not started";

/** Every extension-to-host method of `visualstudio/PROTOCOL.md`, applied to the `CoreHost` of the open solution. */
export class Dispatcher implements MessageHandler {
  readonly #channel: RpcChannel;
  readonly #locations: HostLocations;
  readonly #options: HostPorts["options"];
  readonly #log: Log;
  readonly #exit: () => unknown;
  #host: CoreHost | undefined;
  #root: string | undefined;

  constructor({
    channel,
    locations,
    options,
    log,
    exit
  }: {
    channel: RpcChannel;
    locations: HostLocations;
    options?: HostPorts["options"];
    log: Log;
    exit: () => unknown;
  }) {
    this.#channel = channel;
    this.#locations = locations;
    this.#options = options;
    this.#log = log;
    this.#exit = exit;
  }

  get host() {
    return this.#host;
  }

  notify({ method, params }: { method: string; params: JsonObject }) {
    if (!isIncomingNotification(method)) {
      return false;
    }

    this.#onNotification({
      method,
      params
    });
    return true;
  }

  request({ method, params }: { method: string; params: JsonObject }) {
    return isIncomingRequest(method)
      ? this.#onRequest({
          method,
          params
        })
      : undefined;
  }

  /** Disposes the host and stops watching the settings; nothing runs afterwards. */
  dispose() {
    this.#host?.dispose();
    this.#host = undefined;
    this.#locations.settings.dispose();
  }

  #onNotification({ method, params }: { method: IncomingNotification; params: JsonObject }) {
    switch (method) {
      case INCOMING_NOTIFICATIONS.START:
        this.#log(
          `Starting (Visual Studio extension ${
            textParam({
              params,
              name: "version"
            }) ?? "of unknown version"
          })`
        );
        this.#locations.settings.watch(() => {
          this.#host?.publish();
        });
        this.#useLocale(params);
        this.#start(params);
        return;
      case INCOMING_NOTIFICATIONS.ROOT_CHANGED:
        this.#start(params);
        return;
      case INCOMING_NOTIFICATIONS.PAGE_READY:
        this.#log(`The ${pageSchema.safeParse(params.page).data ?? "unknown"} page loaded`);
        return;
      case INCOMING_NOTIFICATIONS.PAGE_MESSAGE:
        this.#pageMessage(params);
        return;
      case INCOMING_NOTIFICATIONS.ASK:
        this.#ask(params);
        return;
      case INCOMING_NOTIFICATIONS.COMMAND:
        this.#command(params);
        return;
      case INCOMING_NOTIFICATIONS.SHUTDOWN:
        this.dispose();
        this.#exit();
    }
  }

  #onRequest({ method, params }: { method: IncomingRequest; params: JsonObject }) {
    const host = this.#host;
    if (host === undefined) {
      return Promise.reject(new Error(NOT_STARTED));
    }

    // Not async: the answer's promise is passed on as it is, so replies keep their order
    return answerRequest({
      host,
      method,
      params
    });
  }

  /** Follows the language Visual Studio shows its UI in (`locale` of `start`: a BCP 47 tag such as `he-IL`). */
  #useLocale(params: JsonObject) {
    const locale = textParam({
      params,
      name: "locale"
    });
    if (locale !== undefined) {
      setLocale(locale);
    }
  }

  /** Builds the host of `root` in place of the one before. */
  #start(params: JsonObject) {
    const root = rootSchema.safeParse(params.root).data;
    if (root === undefined) {
      this.#log("Ignored a start without a valid root");
      return;
    }

    this.#host?.dispose();
    this.#root = root ?? undefined;
    this.#host = createCoreHost({
      ports: visualStudioPorts({
        channel: this.#channel,
        root: this.#root,
        locations: this.#locations,
        options: this.#options
      })
    });
    this.#log(`Opened ${this.#root ?? "no solution"}`);
  }

  #pageMessage(params: JsonObject) {
    const page = pageSchema.safeParse(params.page).data;
    const message = parseWebviewMessage(params.message);
    if (page === undefined || message === undefined) {
      this.#log("Ignored a malformed page message");
      return;
    }

    this.#host?.receive(message);
  }

  #ask(params: JsonObject) {
    const selection = selectionSchema.safeParse(params.selection).data;
    if (selection === undefined) {
      this.#log("Ignored a malformed ask");
      return;
    }

    this.#showWindow({
      page: "chat",
      isFocusPrompt: true
    });
    this.#host?.focusPrompt(
      prefillOf({
        root: this.#root,
        selection
      })
    );
  }

  #command(params: JsonObject) {
    const run = commandOf(params.name);
    const host = this.#host;
    if (run === undefined || host === undefined) {
      this.#log("Ignored a command that is unknown or came before start");
      return;
    }

    void run({
      host,
      showStep: () => {
        this.#showWindow({
          page: "step",
          isFocusPrompt: false
        });
      }
    });
  }

  #showWindow({ page, isFocusPrompt }: { page: Page; isFocusPrompt: boolean }) {
    this.#channel.notify({
      method: OUTGOING_NOTIFICATIONS.WINDOW_SHOW,
      params: {
        page,
        focusPrompt: isFocusPrompt
      }
    });
  }
}
