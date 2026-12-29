import { translate } from "@/shared/src/i18n/index.ts";
import { PROVIDER_NAMES, VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { errorText } from "@/shared/src/text.ts";

import { signInToChatGpt } from "./chatgpt/voices.ts";
import { signInToClaude } from "./claude/sign-in.ts";
import { signInToGoogle } from "./google/voices.ts";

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

/** How each company that needs it is signed in to; the others speak for anybody. */
const SIGN_INS: Partial<Record<VoiceProvider, (signal?: AbortSignal) => Promise<void>>> = {
  [VoiceProvider.CLAUDE]: signInToClaude,
  [VoiceProvider.GOOGLE]: signInToGoogle,
  [VoiceProvider.CHATGPT]: signInToChatGpt
};

/**
 * Opens the company's own sign-in in a browser window and keeps what its voices need. Every company signs in through the
 * same browser profile, so Google's sign-in made for one is already there for the next.
 */
export async function signInToProvider({ provider, signal }: { provider: VoiceProvider; signal?: AbortSignal }) {
  try {
    await SIGN_INS[provider]?.(signal);
    return { kind: SignInResultKind.SIGNED_IN } satisfies SignInResult;
  } catch (error) {
    return {
      kind: SignInResultKind.FAILED,
      message: translate("voices_sign_in_failed", [errorText(error), PROVIDER_NAMES[provider]])
    } satisfies SignInResult;
  }
}
