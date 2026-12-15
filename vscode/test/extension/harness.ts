import { asExtensionContext, fakeNarration, holdingBackend, registryFor } from "@/vscode/test/support.ts";
import { commands, FakeContext } from "@/vscode/test/vscode-mock.ts";
import { activateWith } from "@/vscode/utils/extension.ts";
import type { HostOptions } from "@/vscode/utils/host/walkthrough-host.ts";
import { EXTENSION_NAMESPACE } from "@/vscode/utils/ids.ts";

export function activated(
  options: HostOptions = {
    registry: registryFor(holdingBackend()),
    narration: fakeNarration(),
    // A typed key passes without asking the provider
    verify: () =>
      Promise.resolve({
        isOk: true,
        message: ""
      })
  }
) {
  const context = new FakeContext();
  activateWith({
    context: asExtensionContext(context),
    options
  });
  return context;
}

export function run(command: string) {
  return commands.executeCommand(`${EXTENSION_NAMESPACE}.${command}`);
}
