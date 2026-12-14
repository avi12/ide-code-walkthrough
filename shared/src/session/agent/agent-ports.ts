import type {
  AgentBackend,
  AgentChoice,
  AgentId,
  ParsedAnswer,
  ReliedPath,
  Walkthrough,
  WalkthroughStep
} from "@/shared/src/index.ts";

export interface AnswerParser {
  parse(agentText: string): ParsedAnswer;
}

export interface PromptBuilder {
  question(text: string): string;
  followUp({ text, step }: { text: string; step: WalkthroughStep | undefined }): string;
  stepQuestion(request: { text: string; step: WalkthroughStep }): string;
  reload({
    walkthrough,
    fromIndex,
    changed
  }: {
    walkthrough: Walkthrough;
    fromIndex: number;
    changed: readonly ReliedPath[];
  }): string;
}

/** Which agents are here and which one a prompt goes to. */
export interface AgentDirectory {
  resolve(choice: AgentChoice): Promise<AgentBackend | undefined>;
  offered(): Promise<readonly AgentId[]>;
}
