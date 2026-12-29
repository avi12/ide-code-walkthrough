import { decodeOpusPackets } from "@/shared/src/audio/decode-opus.ts";
// Claude's side of the narration: the speech service behind claude.ai's Read aloud. It is private and can change at any
// time; it answers only a signed-in account, from a page of its own site (see page.ts). Ported from
// avi/reverse-engineer-edge-tts/src/lib/claude-tts.
import { base64ToBytes } from "@/shared/src/audio/index.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { sanitizeText } from "@/shared/src/narration/index.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { readSignedIn } from "@/shared/src/node/narration/browser-sign-in.ts";
import { spokenWav } from "@/shared/src/node/narration/spoken-wav.ts";
import { failedAttempt, refusedOutcome, signedOutReason } from "@/shared/src/node/narration/voice-client.ts";
import type { ChunkRequest, VoiceClient } from "@/shared/src/node/narration/voice-client.ts";
import { listResult } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import type { VoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import { errorText } from "@/shared/src/text.ts";

import { MAX_REQUEST_LENGTH } from "./constants.ts";
import { askClaude, ClaudeAnswerKind } from "./page.ts";
import type { ClaudeAnswer, ClaudeRequest } from "./page.ts";
import { claudeVoices } from "./voices.ts";

/** The close code that ends a clip, and the one with which the service refuses a request it will not take. */
const NORMAL_CLOSE_CODE = 1000;
const REFUSED_REQUEST_CLOSE_CODE = 1003;
const MAX_SERVER_MESSAGE_LENGTH = 200;

function askSignedIn(request: ClaudeRequest) {
  return readSignedIn(devtools =>
    askClaude({
      devtools,
      request
    })
  );
}

function failed(reason: string) {
  return failedAttempt({ reason: translate("narration_claude_failed", reason) }).outcome;
}

/** Claude's voices. A text comes here only when the listener picked one of them, and only a signed-in one is spoken. */
export function createClaudeClient({
  voices = claudeVoices,
  ask = askSignedIn
}: {
  voices?: VoiceListStore;
  /** The seam tests fake. */
  ask?: (request: ClaudeRequest) => Promise<ClaudeAnswer | undefined>;
} = {}) {
  async function synthesize({ text, voice }: Pick<ChunkRequest, "text" | "voice">) {
    const known = (await voices.load())?.find(({ shortName }) => shortName === voice);
    if (known === undefined) {
      // No list means nobody is signed in; a list without this voice means it is not Claude's
      return (await voices.load()) === undefined
        ? failedAttempt({ reason: signedOutReason(VoiceProvider.CLAUDE) }).outcome
        : refusedOutcome(translate("narration_claude_unknown_voice", voice));
    }

    const spokenText = sanitizeText(text);
    try {
      const answer = await ask({
        kind: "speak",
        voice: known.serverId,
        text: spokenText
      });
      return interpret({
        answer,
        spokenText
      });
    } catch (error) {
      return failed(errorText(error));
    }
  }

  async function interpret({ answer, spokenText }: { answer: ClaudeAnswer | undefined; spokenText: string }) {
    switch (answer?.kind) {
      case ClaudeAnswerKind.SPOKEN:
        break;
      case ClaudeAnswerKind.CHALLENGED:
        return failed(translate("voices_robot_check"));
      case ClaudeAnswerKind.FAILED:
        return failed(answer.reason);
      default:
        return failedAttempt({ reason: signedOutReason(VoiceProvider.CLAUDE) }).outcome;
    }

    if (answer.message !== undefined) {
      return failed(translate("narration_claude_said", answer.message.slice(0, MAX_SERVER_MESSAGE_LENGTH)));
    }

    const hasClip = answer.closeCode === NORMAL_CLOSE_CODE && answer.packets.length > 0;
    if (!hasClip) {
      return failedAttempt({
        reason: translate("narration_claude_closed", answer.closeCode),
        isDropped: answer.closeCode !== REFUSED_REQUEST_CLOSE_CODE
      }).outcome;
    }

    try {
      return spokenWav({
        clip: await decodeOpusPackets(answer.packets.map(base64ToBytes)),
        text: spokenText
      });
    } catch (error) {
      return failed(errorText(error));
    }
  }

  return {
    maxChunkLength: MAX_REQUEST_LENGTH,
    parallelRequests: 1,
    bitsPerSecond: undefined,
    // The service takes 0.7 to 1.5 only, so the finished clip is brought to the speed
    isRateInAudio: false,
    voiceList: async () =>
      listResult({
        provider: VoiceProvider.CLAUDE,
        voices: await voices.load()
      }),
    synthesize
  } satisfies VoiceClient;
}
