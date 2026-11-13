// Builds the client messages as the reference client's messages.ts does (see server-messages.ts for the replies).
import { type Brand, brand } from "@/shared/src/brand.ts";

import { LIVE_DEFAULTS } from "./live-types.ts";
import type { LiveModel, LiveVoice, ResumeHandle, ToolCallId } from "./live-types.ts";

export type ParameterType = "STRING" | "INTEGER" | "BOOLEAN";

export interface FunctionParameter {
  readonly name: string;
  readonly type: ParameterType;
  readonly description: string;
  readonly isRequired: boolean;
}

/** A function Gemini may call, declared in the setup message. */
export interface FunctionDeclaration {
  readonly name: string;
  readonly description: string;
  readonly parameters: readonly FunctionParameter[];
}

export interface SetupOptions {
  readonly model: LiveModel;
  readonly voice: LiveVoice;
  readonly systemInstruction: string;
  readonly tools: readonly FunctionDeclaration[];
  readonly resumeHandle: ResumeHandle | undefined;
}

/** One JSON message for the Live API socket, built only here. */
export type ClientMessage = Brand<string, "ClientMessage">;

/** The answer to one function call: the same id and name, and what came of it in a sentence or two. */
export interface FunctionResponse {
  readonly id: ToolCallId;
  readonly name: string;
  readonly result: string;
}

const MODEL_PREFIX = "models/";

function message(value: unknown) {
  return brand<ClientMessage>(JSON.stringify(value));
}

function textPart(text: string) {
  return { text };
}

function declarationOf(declaration: FunctionDeclaration) {
  const { name, description, parameters } = declaration;
  if (parameters.length === 0) {
    return {
      name,
      description
    };
  }

  return {
    name,
    description,
    parameters: {
      type: "OBJECT",
      properties: Object.fromEntries(
        parameters.map(parameter => [
          parameter.name,
          {
            type: parameter.type,
            description: parameter.description
          }
        ])
      ),
      required: parameters.filter(parameter => parameter.isRequired).map(parameter => parameter.name)
    }
  };
}

export function setupMessage(options: SetupOptions) {
  return message({
    setup: {
      model: `${MODEL_PREFIX}${options.model}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: options.voice
            }
          }
        }
      },
      systemInstruction: {
        parts: [textPart(options.systemInstruction)]
      },
      tools: [{ functionDeclarations: options.tools.map(declarationOf) }],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      contextWindowCompression: {
        slidingWindow: {}
      },
      sessionResumption: options.resumeHandle === undefined ? {} : { handle: options.resumeHandle }
    }
  });
}

/** Mic audio: base64 of 16-bit little-endian PCM at 16 kHz. */
export function audioMessage(pcmBase64: string) {
  return message({
    realtimeInput: {
      audio: {
        mimeType: LIVE_DEFAULTS.MIC_MIME_TYPE,
        data: pcmBase64
      }
    }
  });
}

export function audioEndMessage() {
  return message({
    realtimeInput: {
      audioStreamEnd: true
    }
  });
}

/**
 * A text turn from the IDE. Without `isTurnComplete` it is context Gemini keeps without answering; with it,
 * Gemini answers it out loud.
 */
export function textMessage({ text, isTurnComplete }: { text: string; isTurnComplete: boolean }) {
  return message({
    clientContent: {
      turns: [
        {
          role: "user",
          parts: [textPart(text)]
        }
      ],
      turnComplete: isTurnComplete
    }
  });
}

export function toolResponseMessage(responses: readonly FunctionResponse[]) {
  return message({
    toolResponse: {
      functionResponses: responses.map(response => ({
        id: response.id,
        name: response.name,
        response: {
          result: response.result
        }
      }))
    }
  });
}
