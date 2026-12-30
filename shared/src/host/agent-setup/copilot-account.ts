import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { createWebTokenSource, MICROSOFT_NAME } from "@/shared/src/node/copilot/auth/web-token-source.ts";
import type { MicrosoftAccount } from "@/shared/src/node/copilot/auth/web-token-source.ts";
import { errorText } from "@/shared/src/text.ts";

/** The account Microsoft Copilot answers, and the offer to sign in to it: a browser opens only once the user takes that. */
export function createCopilotAccount({
  notifier,
  source = createWebTokenSource()
}: {
  notifier: HostPorts["notifier"];
  source?: MicrosoftAccount;
}) {
  const closing = new AbortController();

  async function signIn() {
    try {
      await source.signIn(closing.signal);
      notifier.info(translate("copilot_signed_in"));
    } catch (error) {
      if (!closing.signal.aborted) {
        notifier.warn(translate("sign_in_failed", [errorText(error), MICROSOFT_NAME]));
      }
    }
  }

  return {
    source,
    offerSignIn() {
      notifier.offer({
        message: translate("copilot_signed_out"),
        action: translate("sign_in", MICROSOFT_NAME),
        run() {
          void signIn();
        }
      });
    },
    /** Ends a sign-in still going on, and closes its window. */
    dispose() {
      closing.abort();
    }
  };
}
