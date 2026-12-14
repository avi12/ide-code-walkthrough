// The walkthrough session of a host: the conversation with the agent, and the state the pages show.
import type { AgentSources } from "@/shared/src/host/agent-sources.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import type { RecentChats } from "@/shared/src/host/recents/recents-store.ts";
import { followUpPrompt, parseAnswer, questionPrompt, reloadPrompt, stepQuestionPrompt } from "@/shared/src/index.ts";
import { createAgentConversation, createWalkthroughSession } from "@/shared/src/session/index.ts";
import type { SessionStore } from "@/shared/src/session/index.ts";
import type { WalkthroughSettings } from "@/shared/src/settings/index.ts";
import { CONFIG_KEYS } from "@/shared/src/settings/settings-model.ts";

type OnAnswered = Parameters<typeof createAgentConversation>[0]["onAnswered"];

/** The conversation and the session over it, both on the same store. */
export function createHostSession({
  ports,
  store,
  sources,
  recents,
  settings,
  stepSettings,
  onAnswered
}: {
  ports: Pick<HostPorts, "root" | "config">;
  store: SessionStore;
  sources: AgentSources;
  recents: RecentChats;
  settings: () => WalkthroughSettings;
  stepSettings: () => WalkthroughSettings;
  onAnswered: OnAnswered;
}) {
  const conversation = createAgentConversation({
    store,
    projectRoot: ports.root,
    directory: {
      resolve: choice =>
        Promise.resolve(
          sources.registry.resolve({
            choice,
            preferred: undefined
          })
        ),
      offered: () => sources.offered()
    },
    parser: {
      parse: parseAnswer
    },
    settings,
    stepSettings,
    onAnswered
  });
  const session = createWalkthroughSession({
    store,
    conversation,
    prompts: {
      question: questionPrompt,
      followUp: followUpPrompt,
      stepQuestion: stepQuestionPrompt,
      reload: reloadPrompt
    },
    history: recents,
    async chooseAgent(agent) {
      if (agent !== undefined) {
        await ports.config.writer.update(CONFIG_KEYS.AGENT, agent);
      }
    }
  });
  return {
    conversation,
    session
  };
}
