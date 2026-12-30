import type { HostPorts } from "@ide-code-walkthrough/shared/host";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import { Notification, NotificationType } from "intellij-svelte/web-apis";
import type { NotificationOptions } from "intellij-svelte/web-apis";

function balloon(options: NotificationOptions) {
  return new Notification(translate("jb_title"), options);
}

/** Balloons in the IDE's notification area. */
export const balloonNotifier = {
  info(message) {
    balloon({
      body: message,
      type: NotificationType.INFORMATION
    });
  },
  warn(message) {
    balloon({
      body: message,
      type: NotificationType.WARNING
    });
  },
  offer({ message, action, run }) {
    const notification = balloon({
      body: message,
      type: NotificationType.WARNING,
      // The same offer again takes the place of the one before
      tag: action,
      requireInteraction: true,
      actions: [
        {
          action,
          title: action
        }
      ]
    });
    notification.onclick = () => {
      notification.close();
      run();
    };
  }
} satisfies HostPorts["notifier"];
