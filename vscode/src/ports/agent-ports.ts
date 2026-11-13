import type { AgentBackend, AgentChoice, AgentId, ParsedAnswer, WalkthroughStep } from "@ide-code-walkthrough/shared";

export interface AnswerParser {
  parse(agentText: string): ParsedAnswer;
}

export interface PromptBuilder {
  question(text: string): string;
  followUp({ text, step }: { text: string; step: WalkthroughStep | undefined }): string;
}

/** Which agents are here and which one a prompt goes to. */
export interface AgentDirectory {
  resolve(choice: AgentChoice): Promise<AgentBackend | undefined>;
  offered(): Promise<readonly AgentId[]>;
}
