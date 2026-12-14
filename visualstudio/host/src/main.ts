// The Visual Studio extension starts this with stdin and stdout redirected: one JSON message per line each way,
// the log on stderr (`visualstudio/PROTOCOL.md`)
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

import { Dispatcher } from "@/visualstudio/host/src/host/dispatcher.ts";
import { createSettingsFile } from "@/visualstudio/host/src/ports/settings-file.ts";
import { RpcChannel } from "@/visualstudio/host/src/rpc/rpc-channel.ts";

const APP_FOLDER = "CodeWalkthrough";

function log(message: string) {
  process.stderr.write(`[host] ${message}\n`);
}

function appData(variable: "APPDATA" | "LOCALAPPDATA") {
  return join(process.env[variable] ?? homedir(), APP_FOLDER);
}

const channel = new RpcChannel({
  sink: {
    write(line) {
      process.stdout.write(line);
    }
  },
  log
});

/** Leaves once what was written has reached the pipe. */
function leave() {
  channel.close();
  process.stdout.write("", () => {
    process.exit(0);
  });
}

/** A shutdown: the requests that came before it are still answered. */
async function exit() {
  await channel.drain();
  leave();
}

const dispatcher = new Dispatcher({
  channel,
  locations: {
    settings: createSettingsFile({
      path: join(appData("APPDATA"), "settings.json"),
      log
    }),
    stateFolder: join(appData("LOCALAPPDATA"), "state")
  },
  log,
  exit
});
channel.handleWith(dispatcher);

process.on("unhandledRejection", reason => {
  log(`Unhandled failure: ${String(reason)}`);
});

const lines = createInterface({
  input: process.stdin,
  crlfDelay: Number.POSITIVE_INFINITY
});
lines.on("line", line => {
  channel.receive(line);
});
// The extension went away without a shutdown: nothing is left to serve
lines.on("close", () => {
  dispatcher.dispose();
  leave();
});
