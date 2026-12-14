// What the model and effort pickers of the chat and of a step write to the settings.
import { AgentChoiceKind } from "@/shared/src/agent-contract.ts";
import type { AgentId } from "@/shared/src/agent-contract.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import type { HostActions } from "@/shared/src/host/webview/message-router.ts";
import { ChoiceScope } from "@/shared/src/protocol/index.ts";
import { chooseEffort, chooseModel, chooseStepEffort, chooseStepModel } from "@/shared/src/settings/index.ts";
import type { WalkthroughSettings } from "@/shared/src/settings/index.ts";
import { AUTO_AGENT_ID, CONFIG_KEYS } from "@/shared/src/settings/settings-model.ts";

type ModelChange = Parameters<HostActions["setModel"]>[0];
type EffortChange = Parameters<HostActions["setEffort"]>[0];

/** Saves a picked agent and model; picking for the chat also stops following what PADE suggests. */
export function saveModelChoice({
  config,
  useOwnChoice,
  change: { choice, model, scope }
}: {
  config: HostPorts["config"];
  useOwnChoice: () => void;
  change: ModelChange;
}) {
  const { reader, writer } = config;
  if (scope === ChoiceScope.STEP) {
    void chooseStepModel({
      reader,
      writer,
      choice,
      model
    });
    return;
  }

  useOwnChoice();
  void (async () => {
    await writer.update(CONFIG_KEYS.AGENT, choice.kind === AgentChoiceKind.AUTO ? AUTO_AGENT_ID : choice.agent);

    if (choice.kind === AgentChoiceKind.FIXED) {
      await chooseModel({
        reader,
        writer,
        agent: choice.agent,
        model
      });
    }
  })();
}

/** Saves a picked effort for the step's agent, or for the chat's when the chat picker asked. */
export function saveEffortChoice({
  config,
  useOwnChoice,
  stepSettings,
  chatAgent,
  change: { effort, scope }
}: {
  config: HostPorts["config"];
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

  const { reader, writer } = config;
  if (!isForStep) {
    useOwnChoice();
  }

  const choose = isForStep ? chooseStepEffort : chooseEffort;
  void choose({
    reader,
    writer,
    agent,
    effort
  });
}
