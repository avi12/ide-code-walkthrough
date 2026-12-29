import { translate } from "@/shared/src/i18n/index.ts";
import { PROVIDER_NAMES, VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { errorText } from "@/shared/src/text.ts";

import { forgetSignIns } from "./browser-sign-in/browser-sign-in.ts";
import type { SignInOptions } from "./browser-sign-in/browser-sign-in.ts";
import { chatGptSession } from "./chatgpt/service.ts";
import { chatGptVoices, signInToChatGpt } from "./chatgpt/voices.ts";
import { claudeSession } from "./claude/service.ts";
import { signInToClaude } from "./claude/sign-in.ts";
import { claudeVoices } from "./claude/voices.ts";
import { googleSession } from "./google/voice-list.ts";
import { googleVoices, signInToGoogle } from "./google/voices.ts";
import type { SiteSession } from "./site-session.ts";
import type { VoiceListStore } from "./voice-lists/voice-list-store.ts";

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

export const SignOutResultKind = {
  SIGNED_OUT: "signedOut",
  FAILED: "failed"
} as const;

export type SignOutResult =
  | { readonly kind: typeof SignOutResultKind.SIGNED_OUT }
  | {
      readonly kind: typeof SignOutResultKind.FAILED;
      readonly message: string;
    };

/** Which company to sign in to, and how. */
export interface SignInRequest extends SignInOptions {
  readonly provider: VoiceProvider;
}

interface VoiceAccount {
  readonly signIn: (options: SignInOptions) => Promise<void>;
  /** What is kept of it on this computer. */
  readonly session: Pick<SiteSession, "forget">;
  readonly voices: Pick<VoiceListStore, "forget">;
}

/** The account at each company that needs one; the others speak for anybody. */
const ACCOUNTS: Partial<Record<VoiceProvider, VoiceAccount>> = {
  [VoiceProvider.CLAUDE]: {
    signIn: signInToClaude,
    session: claudeSession,
    voices: claudeVoices
  },
  [VoiceProvider.GOOGLE]: {
    signIn: signInToGoogle,
    session: googleSession,
    voices: googleVoices
  },
  [VoiceProvider.CHATGPT]: {
    signIn: signInToChatGpt,
    session: chatGptSession,
    voices: chatGptVoices
  }
};

/**
 * Opens the company's own sign-in in a browser window and keeps what its voices need. Every company signs in through the
 * same browser profile, so Google's sign-in made for one is already there for the next.
 */
export async function signInToProvider({ provider, ...options }: SignInRequest) {
  try {
    await ACCOUNTS[provider]?.signIn(options);
    return { kind: SignInResultKind.SIGNED_IN } satisfies SignInResult;
  } catch (error) {
    return {
      kind: SignInResultKind.FAILED,
      message: translate("voices_sign_in_failed", [errorText(error), PROVIDER_NAMES[provider]])
    } satisfies SignInResult;
  }
}

/**
 * Lets go of the company's account on this computer: its cookies, its voices and what the sign-in browser holds, so the
 * next sign-in asks who it is. The site itself is told nothing, and the listener's own browser stays as it is.
 */
export async function signOutOfProvider(provider: VoiceProvider) {
  const account = ACCOUNTS[provider];
  try {
    await account?.session.forget();
    await account?.voices.forget();
    await forgetSignIns();
    return { kind: SignOutResultKind.SIGNED_OUT } satisfies SignOutResult;
  } catch (error) {
    return {
      kind: SignOutResultKind.FAILED,
      message: translate("voices_sign_out_failed", [errorText(error), PROVIDER_NAMES[provider]])
    } satisfies SignOutResult;
  }
}
