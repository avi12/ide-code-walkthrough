import { posix } from "node:path";

import type { HostPorts, NoticeOffer } from "@ide-code-walkthrough/shared/host";
import { createOsAudio } from "@ide-code-walkthrough/shared/host/os-audio";
import type { SecretVault } from "@ide-code-walkthrough/shared/host/secrets";
import { clipStateTo, webviewChatSurface, webviewStepSurface } from "@ide-code-walkthrough/shared/host/webview";
import { translate } from "@ide-code-walkthrough/shared/i18n";

import { diskProjectFiles } from "@/shared/src/node/files/disk-project-files.ts";
import type { Page } from "@/shared/src/walkthrough/contracts/visual-studio.ts";
import { createEditorPresenter } from "@/visualstudio/host/src/ports/editor-presenter.ts";
import { mementoFile, mementoPath } from "@/visualstudio/host/src/ports/memento-file.ts";
import { lineCountOf, nodeReliance } from "@/visualstudio/host/src/ports/node-files.ts";
import type { SettingsFile } from "@/visualstudio/host/src/ports/settings-file.ts";
import { OUTGOING_NOTIFICATIONS, OUTGOING_REQUESTS } from "@/visualstudio/host/src/rpc/protocol.ts";
import type { NotifyLevel } from "@/visualstudio/host/src/rpc/protocol.ts";
import type { RpcChannel } from "@/visualstudio/host/src/rpc/rpc-channel.ts";

/** Where the host keeps its files: the shared settings file and the folder of per-solution state. */
export interface HostLocations {
  readonly settings: SettingsFile;
  readonly stateFolder: string;
}

/** Secrets live in Visual Studio (DPAPI); the host asks for them. */
function channelVault(channel: RpcChannel) {
  return {
    async get(name) {
      const value = await channel.request({
        method: OUTGOING_REQUESTS.SECRETS_GET,
        params: {
          name
        }
      });
      return typeof value === "string" ? value : undefined;
    },
    async store(name, value) {
      await channel.request({
        method: OUTGOING_REQUESTS.SECRETS_STORE,
        params: {
          name,
          value
        }
      });
    },
    async delete(name) {
      await channel.request({
        method: OUTGOING_REQUESTS.SECRETS_DELETE,
        params: {
          name
        }
      });
    }
  } satisfies SecretVault;
}

/** The `HostPorts` of one solution (or of none), over the stdio channel. */
export function visualStudioPorts({
  channel,
  root,
  locations,
  options
}: {
  channel: RpcChannel;
  root: string | undefined;
  locations: HostLocations;
  options: HostPorts["options"];
}) {
  function postTo(page: Page) {
    return (message: unknown) => {
      channel.notify({
        method: OUTGOING_NOTIFICATIONS.PAGE_POST,
        params: {
          page,
          message
        }
      });
    };
  }

  function notifyAt(level: NotifyLevel) {
    return (message: string) => {
      channel.notify({
        method: OUTGOING_NOTIFICATIONS.NOTIFY,
        params: {
          level,
          message
        }
      });
    };
  }

  /** Answered once the button is pressed or the notice closed; a channel that closes first answers no. */
  async function offer({ message, action, run }: NoticeOffer) {
    const isTaken = await channel
      .request({
        method: OUTGOING_REQUESTS.OFFER,
        params: {
          message,
          action
        }
      })
      .catch(() => false);
    if (isTaken === true) {
      run();
    }
  }

  const chat = webviewChatSurface(postTo("chat"));
  const step = webviewStepSurface(postTo("step"));
  const warn = notifyAt("warn");
  return {
    root,
    config: locations.settings,
    memento: mementoFile(
      mementoPath({
        folder: locations.stateFolder,
        root
      })
    ),
    vault: channelVault(channel),
    environment: process.env,
    chat,
    step,
    // The shared pages ask the host to play, as in VS Code: the host plays and records through the operating system
    audio: createOsAudio({
      post: clipStateTo({
        chat,
        step
      }),
      warn
    }),
    // None when no solution is open and there is no code to light
    presenter:
      root === undefined
        ? undefined
        : createEditorPresenter({
            show(request) {
              channel.notify({
                method: OUTGOING_NOTIFICATIONS.EDITOR_SHOW,
                params: request
              });
            },
            clear() {
              channel.notify({
                method: OUTGOING_NOTIFICATIONS.EDITOR_CLEAR,
                params: {}
              });
            },
            warn,
            lineCountOf,
            pathOf: ({ file }) => posix.join(root, file)
          }),
    reliance: nodeReliance,
    files: root === undefined ? undefined : diskProjectFiles(root),
    notifier: {
      info: notifyAt("info"),
      warn,
      offer
    },
    // Visual Studio's own wording for the narration hint
    hints: {
      narrationOff: translate("vs_hint_narration_off")
    },
    openExternal(url) {
      channel.notify({
        method: OUTGOING_NOTIFICATIONS.OPEN_EXTERNAL,
        params: {
          url
        }
      });
      return Promise.resolve();
    },
    onContext(state) {
      channel.notify({
        method: OUTGOING_NOTIFICATIONS.CONTEXT,
        params: state
      });
    },
    ...(options === undefined ? {} : { options })
  } satisfies HostPorts;
}
