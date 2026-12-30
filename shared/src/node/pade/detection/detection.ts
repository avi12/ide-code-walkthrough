// Gathers what detection looks at (PADE's discovery files, the editor's environment and ancestry, PADE's per-session
// records) through ports; `decideLink` turns the facts into the one link.
import { isBridgeEndpoint, parseBridgeFile } from "@/shared/src/node/pade/bridge/bridge-protocol.ts";
import { decideLink } from "@/shared/src/node/pade/bridge/link-decision.ts";
import { copilotRecord, modelStateRecords } from "@/shared/src/node/pade/records/session-records.ts";
import type { BridgeCandidate } from "@/shared/src/node/pade/types.ts";

import { agentStores, dataDirectory, environmentConversationId, isLaunchedByPade } from "./environment.ts";
import { isSamePath } from "./paths.ts";
import type { DetectionPorts } from "./ports.ts";

const BRIDGE_FOLDER = "ide-bridge";
const MODEL_STATE_FOLDER = "agent-model";

/** Where PADE writes its discovery files; unknown where it keeps no data. */
export function bridgeDirectory(ports: Pick<DetectionPorts, "files" | "environment">) {
  const data = dataDirectory(ports);
  return data === undefined ? undefined : ports.files.join(data, BRIDGE_FOLDER);
}

/** The discovery files that offer a bridge into a session of this project. */
async function bridgeCandidates({ ports, projectRoot }: { ports: DetectionPorts; projectRoot: string }) {
  const directory = bridgeDirectory(ports);
  if (directory === undefined) {
    return [];
  }

  const { files, processes, environment } = ports;
  const { isWindows } = environment;
  const candidates: BridgeCandidate[] = [];
  for (const path of await files.jsonFiles(directory)) {
    const text = await files.readSmall(path);
    const file = text === undefined ? undefined : parseBridgeFile(text);
    const isThisProject =
      file !== undefined &&
      isSamePath({
        left: file.projectRoot,
        right: projectRoot,
        isCaseInsensitive: isWindows
      }) &&
      isBridgeEndpoint({
        endpoint: file.endpoint,
        isWindows
      });
    if (isThisProject) {
      candidates.push({
        file,
        isWriterAlive: processes.isPadeAlive(file.processId)
      });
    }
  }
  return candidates;
}

/** The PADE session this project was opened from, or undefined when PADE did not start the editor. */
export async function detectPadeSession({ ports, projectRoot }: { ports: DetectionPorts; projectRoot: string }) {
  const data = dataDirectory(ports);
  const conversation = environmentConversationId(ports);
  const recorded =
    data === undefined
      ? []
      : await modelStateRecords({
          ports,
          directory: ports.files.join(data, MODEL_STATE_FOLDER),
          projectRoot,
          stores: agentStores(ports)
        });
  const copilot =
    conversation === undefined
      ? undefined
      : await copilotRecord({
          ports,
          conversation,
          projectRoot
        });
  return decideLink({
    bridges: await bridgeCandidates({
      ports,
      projectRoot
    }),
    conversationFromEnvironment: conversation,
    isLaunchedByPade: isLaunchedByPade({
      ports,
      data
    }),
    records: copilot === undefined ? recorded : [...recorded, copilot],
    now: ports.environment.now()
  });
}
