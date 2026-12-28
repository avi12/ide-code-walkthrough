import type { CoreHost } from "@ide-code-walkthrough/shared/host";

interface CommandTarget {
  readonly host: CoreHost;
  showStep(): void;
}

/** The `CommandName`s of `visualstudio/PROTOCOL.md` and what each runs. */
const COMMANDS = new Map<unknown, (target: CommandTarget) => unknown>([
  ["next", ({ host }) => host.next()],
  ["previous", ({ host }) => host.previous()],
  ["cancel", ({ host }) => host.cancel()],
  ["reset", ({ host }) => host.reset()],
  ["narrate", ({ host }) => host.narrate()],
  ["showStep", target => target.showStep()],
  ["toggleEditor", ({ host }) => host.toggleEditor()],
  ["refreshAgents", ({ host }) => host.refreshAgents()],
  ["clearRecents", ({ host }) => host.clearRecents()]
]);

/** What the command called `name` runs; undefined when there is none. */
export function commandOf(name: unknown) {
  return COMMANDS.get(name);
}
