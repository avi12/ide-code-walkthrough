// Builds the client messages as the reference client's messages.ts does (see server-messages.ts for the replies).
import type { Brand } from "@/shared/src/brand.ts";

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

const message = (value: unknown): ClientMessage => JSON.stringify(value) as ClientMessage;

const textPart = (text: string) => ({ text });

const declarationOf = (declaration: FunctionDeclaration) => {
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
};

export const setupMessage = (options: SetupOptions): ClientMessage =>
  message({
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

/** Mic audio: base64 of 16-bit little-endian PCM at 16 kHz. */
export const audioMessage = (pcmBase64: string): ClientMessage =>
  message({
    realtimeInput: {
      audio: {
        mimeType: LIVE_DEFAULTS.micMimeType,
        data: pcmBase64
      }
    }
  });

export const audioEndMessage = (): ClientMessage =>
  message({
    realtimeInput: {
      audioStreamEnd: true
    }
  });

/**
 * A text turn from the IDE. Without `isTurnComplete` it is context Gemini keeps without answering; with it,
 * Gemini answers it out loud.
 */
export const textMessage = (text: string, isTurnComplete: boolean): ClientMessage =>
  message({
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

export const toolResponseMessage = (responses: readonly FunctionResponse[]): ClientMessage =>
  message({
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
