import type { AgentBackend, AgentEvent } from "@/shared/src/agent-contract.ts";

/** A question with no choices made. */
export const REQUEST = {
  projectRoot: "/p",
  prompt: "How does it work?",
  resumeSessionId: undefined,
  model: undefined,
  effort: undefined
} as const;

/** Asks `backend`, and collects its events up to the one that ends the run. */
export async function runToEnd({
  backend,
  projectRoot = REQUEST.projectRoot
}: {
  backend: AgentBackend | undefined;
  projectRoot?: string;
}) {
  const events: AgentEvent[] = [];
  await new Promise<void>(resolve => {
    backend?.start({
      request: {
        ...REQUEST,
        projectRoot
      },
      onEvent(event) {
        events.push(event);

        if (event.type === "finished" || event.type === "failed") {
          resolve();
        }
      }
    });
  });
  return events;
}
