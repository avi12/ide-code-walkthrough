import { translate } from "@ide-code-walkthrough/shared/i18n";
import { Notification, NotificationType } from "intellij-svelte/web-apis";

interface Notifier {
  info(message: string): void;
  warn(message: string): void;
}

/** Balloons in the IDE's notification area. */
export const balloonNotifier = {
  info(message) {
    new Notification(translate("jb_title"), {
      body: message,
      type: NotificationType.INFORMATION
    });
  },
  warn(message) {
    new Notification(translate("jb_title"), {
      body: message,
      type: NotificationType.WARNING
    });
  }
} satisfies Notifier;
