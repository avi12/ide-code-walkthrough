import { trusted } from "@/shared/src/trust.ts";
import { brand } from "@/shared/src/brand.ts";
// Reads a message that crossed the boundary as `unknown`; undefined for anything malformed or unknown.
import type { ChatId, ModelId, TurnId } from "@/shared/src/model.ts";
import { isRecord } from "@/shared/src/walkthrough/fenced-blocks.ts";

import { agentId, effortId } from "./ids.ts";
import type { ChatHostMessage, StepHostMessage, WebviewMessage } from "./messages.ts";
import { REPLY_TARGETS, type ReplyTarget } from "./views.ts";

type Fields = Readonly<Record<string, unknown>>;

function asFields(value: unknown) {
  return isRecord(value) ? value : undefined;
}

function text({ fields, name }: { fields: Fields; name: string }) {
  const value = fields[name];
  return typeof value === "string" ? value : undefined;
}

function whole({ fields, name }: { fields: Fields; name: string }) {
  const value = fields[name];
  const isInteger = typeof value === "number" && Number.isInteger(value);
  return isInteger ? value : undefined;
}

function isReplyTarget(value: string | undefined): value is ReplyTarget {
  return REPLY_TARGETS.some(target => target === value);
}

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
function isBareType(value: string): value is BareType {
  return BARE_TYPES.some(type => type === value);
}

export function parseWebviewMessage(data: unknown) {
  const fields = asFields(data);
  const type =
    fields &&
    text({
      fields,
      name: "type"
    });
  if (!fields || type === undefined) {
    return undefined;
  }

  if (isBareType(type)) {
    return { type } satisfies WebviewMessage | undefined;
  }

  switch (type) {
    case "ask":
    case "stepReply": {
      const body = text({
        fields,
        name: "text"
      });
      return (
        body === undefined
          ? undefined
          : {
              type,
              text: body
            }
      ) satisfies WebviewMessage | undefined;
    }
    case "goTo": {
      const turn = whole({
        fields,
        name: "turn"
      });
      const stepIndex = whole({
        fields,
        name: "stepIndex"
      });
      const isValid = turn !== undefined && stepIndex !== undefined && stepIndex >= 0;
      return (
        isValid
          ? {
              type,
              turn: brand<TurnId>(turn),
              stepIndex
            }
          : undefined
      ) satisfies WebviewMessage | undefined;
    }
    case "setTarget": {
      const target = text({
        fields,
        name: "target"
      });
      return (
        isReplyTarget(target)
          ? {
              type,
              target
            }
          : undefined
      ) satisfies WebviewMessage | undefined;
    }
    case "setModel": {
      const agent = text({
        fields,
        name: "agent"
      });
      const model = text({
        fields,
        name: "model"
      });
      return (
        agent === undefined || model === undefined
          ? undefined
          : {
              type,
              agent: agentId(agent),
              model: model === "" ? "" : brand<ModelId>(model)
            }
      ) satisfies WebviewMessage | undefined;
    }
    case "setEffort": {
      const effort = text({
        fields,
        name: "effort"
      });
      return (
        effort === undefined
          ? undefined
          : {
              type,
              effort: effortId(effort)
            }
      ) satisfies WebviewMessage | undefined;
    }
    case "openRecent":
    case "deleteRecent": {
      const id = text({
        fields,
        name: "id"
      });
      return (
        id === undefined
          ? undefined
          : {
              type,
              id: brand<ChatId>(id)
            }
      ) satisfies WebviewMessage | undefined;
    }
    case "narrationFocus": {
      const sentence = whole({
        fields,
        name: "sentence"
      });
      return (
        sentence === undefined
          ? undefined
          : {
              type,
              sentence
            }
      ) satisfies WebviewMessage | undefined;
    }
    case "openLink": {
      const url = text({
        fields,
        name: "url"
      });
      return (
        url === undefined
          ? undefined
          : {
              type,
              url
            }
      ) satisfies WebviewMessage | undefined;
    }
    case "voiceDevicesFailed": {
      const reason = text({
        fields,
        name: "reason"
      });
      return (
        reason === undefined
          ? undefined
          : {
              type,
              reason
            }
      ) satisfies WebviewMessage | undefined;
    }
    case "voiceMic": {
      const pcm = text({
        fields,
        name: "pcm"
      });
      return (
        pcm === undefined
          ? undefined
          : {
              type,
              pcm
            }
      ) satisfies WebviewMessage | undefined;
    }
    case "voiceSpeaking": {
      const isSpeaking = fields["isSpeaking"];
      return (
        typeof isSpeaking === "boolean"
          ? {
              type,
              isSpeaking
            }
          : undefined
      ) satisfies WebviewMessage | undefined;
    }
    default:
      return undefined;
  }
}

function parseVoiceHostMessage({ fields, type }: { fields: Fields; type: string }) {
  switch (type) {
    case "voiceOpen": {
      const workletUri = text({
        fields,
        name: "workletUri"
      });
      return (
        workletUri === undefined
          ? undefined
          : {
              type,
              workletUri
            }
      ) satisfies ChatHostMessage | undefined;
    }
    case "voiceAudio": {
      const pcm = text({
        fields,
        name: "pcm"
      });
      return (
        pcm === undefined
          ? undefined
          : {
              type,
              pcm
            }
      ) satisfies ChatHostMessage | undefined;
    }
    case "voiceFlush":
      return { type: "voiceFlush" } satisfies ChatHostMessage | undefined;
    case "voiceClose":
      return { type: "voiceClose" } satisfies ChatHostMessage | undefined;
    default:
      return undefined;
  }
}

/** The payload is trusted to be the view the host itself built; only the envelope is checked. */
export function parseChatHostMessage(data: unknown) {
  const fields = asFields(data);
  const type =
    fields &&
    text({
      fields,
      name: "type"
    });
  const voice =
    fields && type !== undefined
      ? parseVoiceHostMessage({
          fields,
          type
        })
      : undefined;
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
        data: trusted<Extract<ChatHostMessage, { type: "state" }>["data"]>(payload)
      } satisfies ChatHostMessage | undefined;
    case "focusPrompt":
      return {
        type,
        data: trusted<Extract<ChatHostMessage, { type: "focusPrompt" }>["data"]>(payload)
      } satisfies ChatHostMessage | undefined;
    default:
      return undefined;
  }
}

export function parseStepHostMessage(data: unknown) {
  const fields = asFields(data);
  const type =
    fields &&
    text({
      fields,
      name: "type"
    });
  if (type === "focusReply") {
    return { type } satisfies StepHostMessage | undefined;
  }

  const payload = fields && asFields(fields["data"]);
  if (!payload) {
    return undefined;
  }

  switch (type) {
    case "step":
      return {
        type,
        data: trusted<Extract<StepHostMessage, { type: "step" }>["data"]>(payload)
      } satisfies StepHostMessage | undefined;
    case "narration":
      return {
        type,
        data: trusted<Extract<StepHostMessage, { type: "narration" }>["data"]>(payload)
      } satisfies StepHostMessage | undefined;
    case "narrationFailed":
      return {
        type,
        data: trusted<Extract<StepHostMessage, { type: "narrationFailed" }>["data"]>(payload)
      } satisfies StepHostMessage | undefined;
    default:
      return undefined;
  }
}
