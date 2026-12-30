// Claude's side of the narration: the speech service behind claude.ai's Read aloud. It is private and can change at any
// time; it answers only a signed-in account (see service.ts). Ported from
// avi/reverse-engineer-edge-tts/src/lib/claude-tts.
import { decodeOpusPackets } from "@/shared/src/audio/decode-opus.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { createAccountClient, spokenWav } from "@/shared/src/node/narration/account-client.ts";
import { NORMAL_CLOSE_CODE } from "@/shared/src/node/narration/speech-socket.ts";
import { expiredOutcome, failedOutcome } from "@/shared/src/node/narration/voice-client.ts";
import type { VoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { askClaudeToSpeak, ClaudeAnswerKind, refusalReason } from "./service.ts";
import type { ClaudeSpeech, SpeechRequest } from "./service.ts";
import { claudeVoices } from "./voices.ts";

/** The page splits text at 800 characters; the service streams a longer one, but only ends when all of it is spoken. */
const MAX_REQUEST_LENGTH = 800;
const MAX_SERVER_MESSAGE_LENGTH = 200;

function failed(reason: string) {
  return failedOutcome(translate("narration_claude_failed", reason));
}

/** Claude's voices. A text comes here only when the listener picked one of them, and only a signed-in one is spoken. */
export function createClaudeClient({
  voices = claudeVoices,
  ask = askClaudeToSpeak
}: {
  voices?: Pick<VoiceListStore, "load" | "hasExpired">;
  /** The seam tests fake. */
  ask?: (request: SpeechRequest) => Promise<ClaudeSpeech>;
} = {}) {
  return createAccountClient({
    provider: VoiceProvider.CLAUDE,
    maxChunkLength: MAX_REQUEST_LENGTH,
    voices,
    failed,
    async say({ text, voice }) {
      const answer = await ask({
        text,
        voice
      });
      if (answer.kind === ClaudeAnswerKind.SIGNED_OUT) {
        return undefined;
      }

      if (answer.kind === ClaudeAnswerKind.TURNED_DOWN) {
        return expiredOutcome(translate("narration_claude_expired"));
      }

      if (answer.kind !== ClaudeAnswerKind.SPOKEN) {
        return failed(refusalReason(answer));
      }

      if (answer.message !== undefined) {
        return failed(translate("narration_claude_said", answer.message.slice(0, MAX_SERVER_MESSAGE_LENGTH)));
      }

      const hasClip = answer.closeCode === NORMAL_CLOSE_CODE && answer.packets.length > 0;
      if (!hasClip) {
        return failedOutcome(translate("narration_claude_closed", answer.closeCode));
      }

      return spokenWav({
        clip: await decodeOpusPackets(answer.packets),
        text
      });
    }
  });
}
