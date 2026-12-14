// One run that outlives the network: when an agent's answer is cut off, it waits and asks only for the rest. To its
// caller it is a single run, so cancelling it, handing it to a hot swap and "still busy" work as for any other.
import type { AgentBackend, AgentEvent, AgentRequest, AgentRun } from "@/shared/src/agent-contract.ts";
import { AgentEventType } from "@/shared/src/agent-contract.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type { SessionId } from "@/shared/src/model.ts";
import { looksLikeNetworkLoss } from "@/shared/src/net/network-failure.ts";
import { backoffDelayMs, RETRY_POLICIES, sleep } from "@/shared/src/net/retry.ts";
import type { RetryPolicy } from "@/shared/src/net/retry.ts";

import { answerText, continuationPrompt, joinAnswers, NOTHING_RECEIVED, readPartialAnswer } from "./partial-answer.ts";

/** Attempts that wrote something yet added no step, after which asking again only spends tokens. */
export const MAX_FRUITLESS_ATTEMPTS = 3;

type Failure = Extract<AgentEvent, { readonly type: typeof AgentEventType.FAILED }>;

export function startResumableRun({
  backend,
  request,
  onEvent,
  policy = RETRY_POLICIES.offline
}: {
  backend: AgentBackend;
  request: AgentRequest;
  onEvent: (event: AgentEvent) => void;
  policy?: RetryPolicy;
}) {
  const controller = new AbortController();
  const { signal } = controller;
  let inner: AgentRun | undefined;
  let received = NOTHING_RECEIVED;
  let session: SessionId | undefined = request.resumeSessionId;
  let waits = 0;
  let fruitless = 0;

  function start(next: AgentRequest) {
    let written = "";
    let isOver = false;
    inner = backend.start({
      request: next,
      onEvent(event) {
        if (isOver) {
          return;
        }

        switch (event.type) {
          case AgentEventType.SESSION:
            session = event.sessionId;
            break;
          case AgentEventType.DELTA:
            written += event.text;
            break;
          case AgentEventType.FINISHED:
            isOver = true;
            onEvent(
              received.steps.length === 0
                ? event
                : {
                    ...event,
                    text: answerText(
                      joinAnswers({
                        earlier: received,
                        later: readPartialAnswer(event.text)
                      })
                    )
                  }
            );
            return;
          case AgentEventType.FAILED:
            isOver = true;
            void failed({
              event,
              written
            });
            return;
          case AgentEventType.PROGRESS:
            break;
        }

        onEvent(event);
      }
    });
  }

  async function failed({ event, written }: { event: Failure; written: string }) {
    const isLost = !signal.aborted && (event.isNetwork ?? looksLikeNetworkLoss(event.message));
    if (!isLost) {
      onEvent(event);
      return;
    }

    const before = received.steps.length;
    received = joinAnswers({
      earlier: received,
      later: readPartialAnswer(written)
    });

    if (received.steps.length > before) {
      waits = 0;
      fruitless = 0;
    } else if (written !== "") {
      fruitless += 1;
    }

    if (fruitless >= MAX_FRUITLESS_ATTEMPTS) {
      onEvent({
        ...event,
        message: translate("error_answer_keeps_dropping", event.message)
      });
      return;
    }

    waits += 1;
    onEvent({
      type: AgentEventType.PROGRESS,
      text: translate("waiting_for_connection")
    });
    const isWaited = await sleep({
      ms: backoffDelayMs({
        policy,
        retry: waits
      }),
      signal
    });
    if (!isWaited) {
      return;
    }

    onEvent({
      type: AgentEventType.PROGRESS,
      text: translate("asking_agent", backend.agent)
    });
    start({
      ...request,
      prompt: continuationPrompt({
        prompt: request.prompt,
        received
      }),
      resumeSessionId: session
    });
  }

  start(request);
  return {
    cancel() {
      controller.abort();
      inner?.cancel();
    }
  } satisfies AgentRun;
}
