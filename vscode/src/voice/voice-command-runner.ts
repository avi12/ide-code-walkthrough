import type { StepCursor } from "@ide-code-walkthrough/shared";
import type { ReplyTarget } from "@ide-code-walkthrough/shared/protocol";
// Runs what the user asked for by voice on the walkthrough and words what came of each, as the tool response.
import { readToolCall, toolResponseMessage } from "@ide-code-walkthrough/shared/voice";
import type { FunctionCall, FunctionResponse, VoiceCommand } from "@ide-code-walkthrough/shared/voice";

import type { SessionSnapshot } from "@/vscode/src/session/snapshot.ts";

import { ENDING, replySent, stepMoved, STOPPED, WALK_THROUGH_STARTED } from "./voice-brief.ts";

/** The part of the walkthrough session a voice command drives. */
export interface WalkthroughPort {
  readonly current: SessionSnapshot;
  readonly canReplyToPade: boolean;
  ask(question: string): void;
  next(): void;
  previous(): void;
  goTo(cursor: StepCursor): void;
  reply(text: string, target: ReplyTarget): void;
  cancel(): void;
}

export interface CommandReports {
  /** A step move the answer already described. */
  readonly onStepReported: (cursor: StepCursor | undefined) => void;
  readonly onEndRequested: () => void;
}

export class VoiceCommandRunner {
  readonly #walkthrough: WalkthroughPort;
  readonly #reports: CommandReports;

  constructor(walkthrough: WalkthroughPort, reports: CommandReports) {
    this.#walkthrough = walkthrough;
    this.#reports = reports;
  }

  respond(calls: readonly FunctionCall[]) {
    const responses = calls.map(call => {
      const reading = readToolCall(call);
      const result = reading.kind === "invalid" ? reading.reason : this.run(reading.command);
      return {
        id: call.id,
        name: call.name,
        result
      } satisfies FunctionResponse;
    });
    return toolResponseMessage(responses);
  }

  run(command: VoiceCommand) {
    switch (command.kind) {
      case "walkThrough":
        this.#walkthrough.ask(command.question);
        return WALK_THROUGH_STARTED;
      case "nextStep":
        return this.#move(() => this.#walkthrough.next());
      case "previousStep":
        return this.#move(() => this.#walkthrough.previous());
      case "goToStep":
        return this.#move(() => {
          const { cursor } = this.#walkthrough.current;
          if (cursor !== undefined) {
            this.#walkthrough.goTo({
              turn: cursor.turn,
              stepIndex: command.stepIndex
            });
          }
        });
      case "reply":
        return this.#reply({
          text: command.text,
          wasPadeRequested: command.isToPade
        });
      case "stop":
        this.#walkthrough.cancel();
        return STOPPED;
      case "endVoiceSession":
        this.#reports.onEndRequested();
        return ENDING;
    }
  }

  /** Moves the cursor and reports the step now on screen, which then needs no briefing of its own. */
  #move(change: () => void) {
    const before = this.#walkthrough.current;
    change();
    const after = this.#walkthrough.current;
    this.#reports.onStepReported(after.cursor);
    return stepMoved({
      before,
      after
    });
  }

  #reply({ text, wasPadeRequested }: { text: string; wasPadeRequested: boolean }) {
    const isToPade = wasPadeRequested && this.#walkthrough.canReplyToPade;
    this.#walkthrough.reply(text, isToPade ? "PADE" : "CHAT");
    return replySent({
      isToPade,
      wasPadeRequested
    });
  }
}
