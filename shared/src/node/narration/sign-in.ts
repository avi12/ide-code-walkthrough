import { translate } from "@/shared/src/i18n/index.ts";
import { PROVIDER_NAMES, VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";

import { claudeSessionStore } from "./claude/session-store.ts";
import { signInToClaude } from "./claude/sign-in.ts";

export const SignInResultKind = {
  SIGNED_IN: "signedIn",
  FAILED: "failed"
} as const;

export type SignInResult =
  | { readonly kind: typeof SignInResultKind.SIGNED_IN }
  | {
      readonly kind: typeof SignInResultKind.FAILED;
      readonly message: string;
    };

/**
 * Opens the company's own sign-in in a browser window and keeps what comes of it sealed to this account. Every company
 * signs in through the same browser profile, so Google's sign-in made for one is already there for the next.
 */
export async function signInToProvider({ provider, signal }: { provider: VoiceProvider; signal?: AbortSignal }) {
  try {
    if (provider === VoiceProvider.CLAUDE) {
      await claudeSessionStore.save(await signInToClaude(signal === undefined ? {} : { signal }));
      return { kind: SignInResultKind.SIGNED_IN } satisfies SignInResult;
    }

    return {
      kind: SignInResultKind.FAILED,
      message: translate("voices_sign_in_failed", ["no sign-in", PROVIDER_NAMES[provider]])
    } satisfies SignInResult;
  } catch (error) {
    return {
      kind: SignInResultKind.FAILED,
      message: translate("voices_sign_in_failed", [
        error instanceof Error ? error.message : String(error),
        PROVIDER_NAMES[provider]
      ])
    } satisfies SignInResult;
  }
}
