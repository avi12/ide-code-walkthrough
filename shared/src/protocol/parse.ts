// Reads a message that crossed the boundary as `unknown`; undefined for anything malformed or unknown.
import type { ChatId, ModelId, TurnId } from "@/shared/src/model.ts";

import { agentId, effortId } from "./ids.ts";
import type { ChatHostMessage, StepHostMessage, WebviewMessage } from "./messages.ts";
import { REPLY_TARGETS, type ReplyTarget } from "./views.ts";

type Fields = Readonly<Record<string, unknown>>;

const asFields = (value: unknown): Fields | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : undefined;

const text = (fields: Fields, name: string): string | undefined => {
  const value = fields[name];
  return typeof value === "string" ? value : undefined;
};

const whole = (fields: Fields, name: string): number | undefined => {
  const value = fields[name];
  return typeof value === "number" && Number.isInteger(value) ? value : undefined;
};

const isReplyTarget = (value: string | undefined): value is ReplyTarget =>
  REPLY_TARGETS.some(target => target === value);

const BARE_TYPES = [
  "ready",
  "clearRecents",
  "next",
  "previous",
  "cancel",
  "reset",
  "mic",
  "narrate",
  "voiceDevicesReady"
] as const;
type BareType = (typeof BARE_TYPES)[number];
const isBareType = (value: string): value is BareType => BARE_TYPES.some(type => type === value);

export function parseWebviewMessage(data: unknown): WebviewMessage | undefined {
  const fields = asFields(data);
  const type = fields && text(fields, "type");
  if (!fields || type === undefined) {
    return undefined;
  }

  if (isBareType(type)) {
    return { type };
  }

  switch (type) {
    case "ask":
    case "stepReply": {
      const body = text(fields, "text");
      return body === undefined
        ? undefined
        : {
            type,
            text: body
          };
    }
    case "goTo": {
      const turn = whole(fields, "turn");
      const stepIndex = whole(fields, "stepIndex");
      const isValid = turn !== undefined && stepIndex !== undefined && stepIndex >= 0;
      return isValid
        ? {
            type,
            turn: turn as TurnId,
            stepIndex
          }
        : undefined;
    }
    case "setTarget": {
      const target = text(fields, "target");
      return isReplyTarget(target)
        ? {
            type,
            target
          }
        : undefined;
    }
    case "setModel": {
      const agent = text(fields, "agent");
      const model = text(fields, "model");
      return agent === undefined || model === undefined
        ? undefined
        : {
            type,
            agent: agentId(agent),
            model: model as ModelId | ""
          };
    }
    case "setEffort": {
      const effort = text(fields, "effort");
      return effort === undefined
        ? undefined
        : {
            type,
            effort: effortId(effort)
          };
    }
    case "openRecent":
    case "deleteRecent": {
      const id = text(fields, "id");
      return id === undefined
        ? undefined
        : {
            type,
            id: id as ChatId
          };
    }
    case "narrationFocus": {
      const sentence = whole(fields, "sentence");
      return sentence === undefined
        ? undefined
        : {
            type,
            sentence
          };
    }
    case "openLink": {
      const url = text(fields, "url");
      return url === undefined
        ? undefined
        : {
            type,
            url
          };
    }
    case "voiceDevicesFailed": {
      const reason = text(fields, "reason");
      return reason === undefined
        ? undefined
        : {
            type,
            reason
          };
    }
    case "voiceMic": {
      const pcm = text(fields, "pcm");
      return pcm === undefined
        ? undefined
        : {
            type,
            pcm
          };
    }
    case "voiceSpeaking": {
      const isSpeaking = fields["isSpeaking"];
      return typeof isSpeaking === "boolean"
        ? {
            type,
            isSpeaking
          }
        : undefined;
    }
    default:
      return undefined;
  }
}

const parseVoiceHostMessage = (fields: Fields, type: string): ChatHostMessage | undefined => {
  switch (type) {
    case "voiceOpen": {
      const workletUri = text(fields, "workletUri");
      return workletUri === undefined
        ? undefined
        : {
            type,
            workletUri
          };
    }
    case "voiceAudio": {
      const pcm = text(fields, "pcm");
      return pcm === undefined
        ? undefined
        : {
            type,
            pcm
          };
    }
    case "voiceFlush":
    case "voiceClose":
      return { type };
    default:
      return undefined;
  }
};

/** The payload is trusted to be the view the host itself built; only the envelope is checked. */
export function parseChatHostMessage(data: unknown): ChatHostMessage | undefined {
  const fields = asFields(data);
  const type = fields && text(fields, "type");
  const voice = fields && type !== undefined ? parseVoiceHostMessage(fields, type) : undefined;
  if (voice !== undefined) {
    return voice;
  }

  const payload = fields && asFields(fields["data"]);
  if (!payload) {
    return undefined;
  }

  switch (type) {
    case "state":
      return {
        type,
        data: payload as unknown as Extract<ChatHostMessage, { type: "state" }>["data"]
      };
    case "focusPrompt":
      return {
        type,
        data: payload as unknown as Extract<ChatHostMessage, { type: "focusPrompt" }>["data"]
      };
    default:
      return undefined;
  }
}

export function parseStepHostMessage(data: unknown): StepHostMessage | undefined {
  const fields = asFields(data);
  const type = fields && text(fields, "type");
  if (type === "focusReply") {
    return { type };
  }

  const payload = fields && asFields(fields["data"]);
  if (!payload) {
    return undefined;
  }

  switch (type) {
    case "step":
      return {
        type,
        data: payload as unknown as Extract<StepHostMessage, { type: "step" }>["data"]
      };
    case "narration":
      return {
        type,
        data: payload as unknown as Extract<StepHostMessage, { type: "narration" }>["data"]
      };
    case "narrationFailed":
      return {
        type,
        data: payload as unknown as Extract<StepHostMessage, { type: "narrationFailed" }>["data"]
      };
    default:
      return undefined;
  }
}
