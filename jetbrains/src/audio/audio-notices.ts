import { translate } from "@ide-code-walkthrough/shared/i18n";
import { Notification, NotificationType } from "intellij-svelte/web-apis";

/** Says in a balloon that a clip could not be played; the cause stays in the message for the user and the log. */
export function reportClipFailure(error: unknown) {
  const detail = error instanceof Error ? error.message : String(error);
  new Notification(translate("jb_title"), {
    body: translate("audio_play_failed", detail),
    type: NotificationType.ERROR
  });
}
