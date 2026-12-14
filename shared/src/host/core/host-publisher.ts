import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { createPublisher } from "@/shared/src/host/publisher.ts";
import { createRemoteLogos } from "@/shared/src/node/index.ts";

type PublisherSources = Omit<Parameters<typeof createPublisher>[0], "ports">;

/** The publisher over the host's pages and editor, and the logo downloads it draws from where there are any. */
export function createHostPublisher({
  ports,
  onLogosChange,
  ...sources
}: PublisherSources & {
  ports: HostPorts;
  onLogosChange: () => void;
}) {
  const logos =
    ports.logoFolder === undefined
      ? undefined
      : createRemoteLogos({
          folder: ports.logoFolder,
          onChange: onLogosChange
        });
  const publisher = createPublisher({
    ...sources,
    ports: {
      logos,
      chat: ports.chat,
      presenter: ports.presenter,
      canAddAgent: ports.addAgent !== undefined,
      canManageModels: ports.manageModels !== undefined,
      onContext(context) {
        ports.onContext({
          ...context,
          isEditorShown: ports.presenter?.isEnabled ?? true
        });
      }
    }
  });
  return {
    publisher,
    logos
  };
}
