// What the model and effort pickers of the chat and of a step write to the settings.
import { AgentChoiceKind } from "@/shared/src/agent-contract.ts";
import type { AgentId } from "@/shared/src/agent-contract.ts";
import type { HostActions } from "@/shared/src/host/webview/message-router.ts";
import { ChoiceScope } from "@/shared/src/protocol/index.ts";
import { agentChoiceId, chooseForAgent, chooseStepEffort, chooseStepModel } from "@/shared/src/settings/index.ts";
import type { ConfigStore, WalkthroughSettings } from "@/shared/src/settings/index.ts";
import { CONFIG_KEYS } from "@/shared/src/settings/settings-model.ts";

type ModelChange = Parameters<HostActions["setModel"]>[0];
type EffortChange = Parameters<HostActions["setEffort"]>[0];

/** Saves a picked agent and model; picking for the chat also stops following what PADE suggests. */
export async function saveModelChoice({
  config,
  useOwnChoice,
  change: { choice, model, scope }
}: {
  config: ConfigStore;
  useOwnChoice: () => void;
  change: ModelChange;
}) {
  if (scope === ChoiceScope.STEP) {
    await chooseStepModel({
      config,
      choice,
      model
    });
    return;
  }

  useOwnChoice();
  await config.writer.update(CONFIG_KEYS.AGENT, agentChoiceId(choice));

  if (choice.kind === AgentChoiceKind.FIXED) {
    await chooseForAgent({
      config,
      key: CONFIG_KEYS.MODELS,
      agent: choice.agent,
      value: model
    });
  }
}

/** Saves a picked effort for the step's agent, or for the chat's when the chat picker asked. */
export async function saveEffortChoice({
  config,
  useOwnChoice,
  stepSettings,
  chatAgent,
  change: { effort, scope }
}: {
  config: ConfigStore;
  useOwnChoice: () => void;
  stepSettings: () => WalkthroughSettings;
  chatAgent: AgentId | undefined;
  change: EffortChange;
}) {
  const isForStep = scope === ChoiceScope.STEP;
  const stepAgent = isForStep ? stepSettings().agent : undefined;
  const agent = stepAgent?.kind === AgentChoiceKind.FIXED ? stepAgent.agent : chatAgent;
  if (agent === undefined) {
    return;
  }

  if (isForStep) {
    await chooseStepEffort({
      config,
      agent,
      effort
    });
    return;
  }

  useOwnChoice();
  await chooseForAgent({
    config,
    key: CONFIG_KEYS.EFFORTS,
    agent,
    value: effort
  });
}
