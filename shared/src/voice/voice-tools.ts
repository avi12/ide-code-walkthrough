import type { FunctionDeclaration, FunctionParameter } from "./live-messages.ts";
import type { FunctionCall } from "./server-messages.ts";

/** What the user asked for by voice, once Gemini turned it into a function call. */
export type VoiceCommand =
  /** Ask the coding agent; it explores the project and answers with a walkthrough. */
  | {
      readonly kind: "walkThrough";
      readonly question: string;
    }
  | { readonly kind: "nextStep" }
  | { readonly kind: "previousStep" }
  /** 0-based, as the walkthrough cursor counts. */
  | {
      readonly kind: "goToStep";
      readonly stepIndex: number;
    }
  /** A follow-up about the step on screen; to PADE only when the user said so. */
  | {
      readonly kind: "reply";
      readonly text: string;
      readonly isToPade: boolean;
    }
  /** Cancels the agent's run. */
  | { readonly kind: "stop" }
  | { readonly kind: "endVoiceSession" };

/** How a function call reads: a command, or why it cannot be one (told back to Gemini). */
export type ToolCallReading =
  | {
      readonly kind: "command";
      readonly command: VoiceCommand;
    }
  | {
      readonly kind: "invalid";
      readonly reason: string;
    };

export interface VoiceTool extends FunctionDeclaration {
  readonly parameters: readonly FunctionParameter[];
}

function required({ name, type, description }: { name: string; type: FunctionParameter["type"]; description: string }) {
  return {
    name,
    type,
    description,
    isRequired: true
  } satisfies FunctionParameter;
}

/** The functions Gemini may call; `name` is what it calls them by. */
export const VOICE_TOOLS = [
  {
    name: "walk_through",
    description:
      "Ask the coding agent, which reads the project's code, how something works. It answers with a step-by-step " +
      "walkthrough shown beside the code, after a minute or two. Use it for any question that needs the code.",
    parameters: [
      required({
        name: "question",
        type: "STRING",
        description: "The user's question, complete and self-contained, in English"
      })
    ]
  },
  {
    name: "next_step",
    description: "Show the walkthrough's next step.",
    parameters: []
  },
  {
    name: "previous_step",
    description: "Show the walkthrough's previous step.",
    parameters: []
  },
  {
    name: "go_to_step",
    description: "Show one step of the walkthrough by its number.",
    parameters: [
      required({
        name: "step_number",
        type: "INTEGER",
        description: "The step's number as the user says it, starting at 1"
      })
    ]
  },
  {
    name: "reply",
    description:
      "Send a follow-up about the step on screen to the coding agent, when the context you have cannot answer it. " +
      "Its answer arrives later.",
    parameters: [
      required({
        name: "text",
        type: "STRING",
        description: "The follow-up, complete and self-contained"
      }),
      {
        name: "to_pade",
        type: "BOOLEAN",
        description: "True only when the user asks to send it to PADE",
        isRequired: false
      }
    ]
  },
  {
    name: "stop",
    description: "Stop the coding agent's current run when the user asks to stop or cancel it.",
    parameters: []
  },
  {
    name: "end_voice_session",
    description: "End this voice conversation when the user says goodbye or asks to.",
    parameters: []
  }
] as const satisfies readonly VoiceTool[];

export type VoiceToolName = (typeof VOICE_TOOLS)[number]["name"];

export function voiceToolByName(name: string) {
  return VOICE_TOOLS.find(tool => tool.name === name);
}

type Args = Readonly<Record<string, unknown>>;

function textArg({ args, name }: { args: Args; name: string }) {
  const value = args[name];
  const text = typeof value === "string" ? value.trim() : "";
  return text === "" ? undefined : text;
}

/** Gemini may send a whole number as `2` or `2.0`. */
function positiveWholeArg({ args, name }: { args: Args; name: string }) {
  const value = args[name];
  const isPositiveWhole = typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2_147_483_647;
  return isPositiveWhole ? value : undefined;
}

function commandOf({ name, args }: { name: VoiceToolName; args: Args }) {
  switch (name) {
    case "walk_through": {
      const question = textArg({
        args,
        name: "question"
      });
      return (
        question === undefined
          ? undefined
          : {
              kind: "walkThrough",
              question
            }
      ) satisfies VoiceCommand | undefined;
    }
    case "next_step":
      return { kind: "nextStep" } satisfies VoiceCommand | undefined;
    case "previous_step":
      return { kind: "previousStep" } satisfies VoiceCommand | undefined;
    case "go_to_step": {
      const stepNumber = positiveWholeArg({
        args,
        name: "step_number"
      });
      return (
        stepNumber === undefined
          ? undefined
          : {
              kind: "goToStep",
              stepIndex: stepNumber - 1
            }
      ) satisfies VoiceCommand | undefined;
    }
    case "reply": {
      const text = textArg({
        args,
        name: "text"
      });
      return (
        text === undefined
          ? undefined
          : {
              kind: "reply",
              text,
              isToPade: args["to_pade"] === true
            }
      ) satisfies VoiceCommand | undefined;
    }
    case "stop":
      return { kind: "stop" } satisfies VoiceCommand | undefined;
    case "end_voice_session":
      return { kind: "endVoiceSession" } satisfies VoiceCommand | undefined;
  }
}

/** Reads Gemini's function calls into commands. */
export function readToolCall(call: FunctionCall) {
  const tool = voiceToolByName(call.name);
  if (tool === undefined) {
    return {
      kind: "invalid",
      reason: `There is no function named ${call.name}`
    } satisfies ToolCallReading;
  }

  const command = commandOf({
    name: tool.name,
    args: call.args
  });
  if (command !== undefined) {
    return {
      kind: "command",
      command
    } satisfies ToolCallReading;
  }

  const needed = tool.parameters.filter(parameter => parameter.isRequired).map(parameter => parameter.name);
  return {
    kind: "invalid",
    reason: `${tool.name} needs ${needed.join(", ")}`
  } satisfies ToolCallReading;
}
