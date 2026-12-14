import type { VoiceTyping } from "@/shared/src/host/core/voice-typing.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { DictationOutcomeKind } from "@/shared/src/node/speech/system-dictation.ts";
import type { SystemDictation } from "@/shared/src/node/speech/system-dictation.ts";
import { MicMode } from "@/shared/src/settings/settings-model.ts";

/**
 * What the microphone button does in the chosen mode: the system's own voice typing into the focused prompt
 * (Windows, macOS), our speech engine where the system has none (Linux), or nothing when it is off.
 */
export function pressMic({
  ports,
  micMode,
  dictation,
  voiceTyping
}: {
  ports: Pick<HostPorts, "chat" | "notifier">;
  micMode: MicMode;
  dictation: SystemDictation | undefined;
  voiceTyping: VoiceTyping | undefined;
}) {
  if (micMode !== MicMode.VOICE_TYPING) {
    return;
  }

  if (dictation === undefined) {
    voiceTyping?.press();
    return;
  }

  ports.chat.focusPrompt({ text: null });
  void dictation.start().then(outcome => {
    if (outcome.kind === DictationOutcomeKind.FAILED) {
      ports.notifier.warn(translate("system_dictation_failed", outcome.reason));
    }
  });
}
