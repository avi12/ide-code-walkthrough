import type { AgentBackend, AgentChoice, AgentId } from "@/shared/src/index.ts";

/** Which agents are here and which one a prompt goes to. */
export interface AgentDirectory {
  resolve(choice: AgentChoice): Promise<AgentBackend | undefined>;
  offered(): Promise<readonly AgentId[]>;
}
