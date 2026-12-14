import type { CoreHost } from "@ide-code-walkthrough/shared/host";

import type { CommandName } from "@/visualstudio/host/src/rpc/protocol.ts";

export function runCommand({ name, host, showStep }: { name: CommandName; host: CoreHost; showStep: () => void }) {
  switch (name) {
    case "next":
      host.next();
      return;
    case "previous":
      host.previous();
      return;
    case "cancel":
      host.cancel();
      return;
    case "reset":
      host.reset();
      return;
    case "narrate":
      host.narrate();
      return;
    case "showStep":
      showStep();
      return;
    case "toggleEditor":
      void host.toggleEditor();
      return;
    case "refreshAgents":
      void host.refreshAgents();
      return;
    case "clearRecents":
      host.clearRecents();
  }
}
