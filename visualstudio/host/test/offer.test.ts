import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { visualStudioPorts } from "@/visualstudio/host/src/host/visual-studio-ports.ts";
import { createSettingsFile } from "@/visualstudio/host/src/ports/settings-file.ts";
import { RpcChannel } from "@/visualstudio/host/src/rpc/rpc-channel.ts";

function log() {}

/** The host's notices, in a Visual Studio whose user answers every offer with `isTaken`. */
function notifierAnswering(isTaken: boolean) {
  const channel = new RpcChannel({
    sink: {
      write(line) {
        const message: unknown = JSON.parse(line);
        if (isRecord(message)) {
          queueMicrotask(() => {
            channel.receive(
              JSON.stringify({
                id: message.id,
                result: isTaken
              })
            );
          });
        }
      }
    },
    log
  });
  return visualStudioPorts({
    channel,
    root: undefined,
    locations: {
      settings: createSettingsFile({
        path: join(tmpdir(), "no-settings.json"),
        log
      }),
      stateFolder: tmpdir()
    },
    options: undefined
  }).notifier;
}

describe("an offer in Visual Studio", () => {
  it.each([true, false])("runs only when its button is pressed (%s)", async isTaken => {
    const run = vi.fn();
    await notifierAnswering(isTaken).offer({
      message: "Sign in",
      action: "Sign in to Microsoft",
      run
    });
    expect(run).toHaveBeenCalledTimes(isTaken ? 1 : 0);
  });
});
