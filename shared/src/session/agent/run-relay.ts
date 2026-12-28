// The events of one agent run, delivered to whichever version of the extension is listening: a hot swap detaches the
// old listener and attaches the next, which gets what arrived in between
import { z } from "zod";

import { createGuard } from "@/shared/src/guard.ts";
import type { AgentEvent, AgentRun } from "@/shared/src/index.ts";

type Listener = (event: AgentEvent) => void;

const ownRelays = new WeakSet<object>();

/** Delivers a run's events to the attached listener, holding them while none is attached. */
export function createRunRelay() {
  let listener: Listener | undefined;
  const waiting: AgentEvent[] = [];
  const relay = {
    push(event: AgentEvent) {
      if (listener === undefined) {
        waiting.push(event);
      } else {
        listener(event);
      }
    },
    attach(next: Listener) {
      listener = next;
      for (const event of waiting.splice(0)) {
        next(event);
      }
    },
    detach() {
      listener = undefined;
    }
  };
  ownRelays.add(relay);
  return relay;
}

/** One run's relay. */
export type RunRelay = ReturnType<typeof createRunRelay>;

/** Whether `value` is a relay this version of the module made. */
export function isOwnRelay(value: object): value is RunRelay {
  return ownRelays.has(value);
}

const methodSchema = z.custom(value => typeof value === "function");
const cancellableSchema = z.looseObject({ cancel: methodSchema });
const attachableSchema = z.looseObject({ attach: methodSchema });

// Checked by their methods and kept as they are: a parsed copy would lose an earlier version's class
const runHandoverSchema = z.object({
  run: z.custom<AgentRun>(createGuard(cancellableSchema)),
  relay: z.custom<Pick<RunRelay, "attach">>(createGuard(attachableSchema)),
  /** When the agent was asked; an earlier version may not say. */
  askedAt: z.exactOptional(z.number())
});

/** A run in progress, as one version of the extension hands it to the next. */
export type RunHandover<Into> = Readonly<z.infer<typeof runHandoverSchema>> & { readonly into: Into | undefined };

/** Whether `value` is a run an earlier version handed over. */
export function isRunHandover<Into>(value: unknown): value is RunHandover<Into> {
  return createGuard(runHandoverSchema)(value);
}
