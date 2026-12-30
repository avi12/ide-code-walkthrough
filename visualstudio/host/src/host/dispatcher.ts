import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import type { CoreHost, HostPorts } from "@ide-code-walkthrough/shared/host";
import { setLocale } from "@ide-code-walkthrough/shared/i18n";
import { parseWebviewMessage } from "@ide-code-walkthrough/shared/protocol";

import { pageSchema, rootSchema, selectionSchema } from "@/shared/src/walkthrough/contracts/visual-studio.ts";
import type { Page } from "@/shared/src/walkthrough/contracts/visual-studio.ts";
import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { COMMANDS } from "@/visualstudio/host/src/host/commands.ts";
import { prefillOf } from "@/visualstudio/host/src/host/prefill.ts";
import { answerRequest } from "@/visualstudio/host/src/host/requests.ts";
import { visualStudioPorts } from "@/visualstudio/host/src/host/visual-studio-ports.ts";
import type { HostLocations } from "@/visualstudio/host/src/host/visual-studio-ports.ts";
import {
  INCOMING_NOTIFICATIONS,
  isIncomingRequest,
  OUTGOING_NOTIFICATIONS,
  textParam
} from "@/visualstudio/host/src/rpc/protocol.ts";
import type { Log, MethodCall, RpcChannel } from "@/visualstudio/host/src/rpc/rpc-channel.ts";

/** Every extension-to-host method of `visualstudio/PROTOCOL.md`, applied to the `CoreHost` of the open solution. */
export function createDispatcher({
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
  let host: CoreHost | undefined;
  let root: string | undefined;

  function start(params: JsonObject) {
    const version = textParam({
      params,
      name: "version"
    });
    log(`Starting (Visual Studio extension ${version ?? "of unknown version"})`);
    locations.settings.watch(() => {
      host?.publish();
    });
    // The language Visual Studio shows its UI in, a BCP 47 tag such as `he-IL`
    const locale = textParam({
      params,
      name: "locale"
    });
    if (locale !== undefined) {
      setLocale(locale);
    }

    openRoot(params);
  }

  /** Builds the host of the solution at `params.root` in place of the one before. */
  function openRoot(params: JsonObject) {
    const opened = rootSchema.safeParse(params.root).data;
    if (opened === undefined) {
      log("Ignored a start without a valid root");
      return;
    }

    host?.dispose();
    root = opened ?? undefined;
    host = createCoreHost({
      ports: visualStudioPorts({
        channel,
        root,
        locations,
        options
      })
    });
    log(`Opened ${root ?? "no solution"}`);
  }

  function receivePageMessage(params: JsonObject) {
    const page = pageSchema.safeParse(params.page).data;
    const message = parseWebviewMessage(params.message);
    if (page === undefined || message === undefined) {
      log("Ignored a malformed page message");
      return;
    }

    host?.receive(message);
  }

  function ask(params: JsonObject) {
    const selection = selectionSchema.safeParse(params.selection).data;
    if (selection === undefined) {
      log("Ignored a malformed ask");
      return;
    }

    showWindow("chat");
    host?.focusPrompt(
      prefillOf({
        root,
        selection
      })
    );
  }

  function runCommand(params: JsonObject) {
    const run = COMMANDS.get(params.name);
    if (run === undefined || host === undefined) {
      log("Ignored a command that is unknown or came before start");
      return;
    }

    void run({
      host,
      showStep() {
        showWindow("step");
      }
    });
  }

  /** Brings up a page's window: the chat's to type in, so with the focus in its prompt. */
  function showWindow(page: Page) {
    channel.notify({
      method: OUTGOING_NOTIFICATIONS.WINDOW_SHOW,
      params: {
        page,
        focusPrompt: page === "chat"
      }
    });
  }

  /** Disposes the host and stops watching the settings; nothing runs afterwards. */
  function dispose() {
    host?.dispose();
    host = undefined;
    locations.settings.dispose();
  }

  return {
    get host() {
      return host;
    },
    notify({ method, params }: MethodCall) {
      switch (method) {
        case INCOMING_NOTIFICATIONS.START:
          start(params);
          return true;
        case INCOMING_NOTIFICATIONS.ROOT_CHANGED:
          openRoot(params);
          return true;
        case INCOMING_NOTIFICATIONS.PAGE_READY:
          log(`The ${pageSchema.safeParse(params.page).data ?? "unknown"} page loaded`);
          return true;
        case INCOMING_NOTIFICATIONS.PAGE_MESSAGE:
          receivePageMessage(params);
          return true;
        case INCOMING_NOTIFICATIONS.ASK:
          ask(params);
          return true;
        case INCOMING_NOTIFICATIONS.COMMAND:
          runCommand(params);
          return true;
        case INCOMING_NOTIFICATIONS.SHUTDOWN:
          dispose();
          exit();
          return true;
        default:
          return false;
      }
    },
    // Not async: the answer's promise is passed on as it is, so replies keep their order
    request({ method, params }: MethodCall) {
      if (!isIncomingRequest(method)) {
        return undefined;
      }

      if (host === undefined) {
        return Promise.reject(new Error("The host has not started"));
      }

      return answerRequest({
        host,
        method,
        params
      });
    },
    dispose
  };
}
