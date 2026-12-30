import { translate } from "@/shared/src/i18n/index.ts";
import { PROVIDER_NAMES, VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import type { SignInPage } from "@/shared/src/node/browser/sign-in-profile.ts";
import { errorText } from "@/shared/src/text.ts";

import { CHATGPT_SIGN_IN_URL, CHATGPT_SIGNED_IN_URL, chatGptSession } from "./chatgpt/service.ts";
import { chatGptVoices, fetchChatGptVoices } from "./chatgpt/voices.ts";
import { CLAUDE_SIGN_IN_URL, CLAUDE_SIGNED_IN_URL, claudeSession } from "./claude/service.ts";
import { claudeVoices, fetchClaudeVoices } from "./claude/voices.ts";
import { GEMINI_URL, GOOGLE_SIGN_IN_URL, googleSession, readGoogleVoices } from "./google/voice-list.ts";
import { googleVoices } from "./google/voices.ts";
import { initialsAvatar, pictureAvatar } from "./site/account/avatar.ts";
import { accountLabel } from "./site/account/site-account.ts";
import { forgetSignIns, signInInBrowser } from "./site/site-sign-in.ts";
import type { SignIn, SignInOptions } from "./site/site-sign-in.ts";
import type { ServerVoice } from "./voice-lists/server-voice.ts";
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

/** Who is signed in to a company, as the settings show it. */
export interface SignedInAccount {
  /** The account's address or, where it has none, its name. */
  readonly label: string;
  /** Its picture, or its initials, as a round SVG. */
  readonly avatar: string;
}

/** The company's own sign-in page, and what is kept on this computer of who signed in there. */
interface VoiceAccount extends SignInPage, SignIn<ServerVoice[]> {
  readonly voices: Pick<VoiceListStore, "keep" | "signedOut">;
}

/** The account at each company there is one to have at. */
const ACCOUNTS: Partial<Record<VoiceProvider, VoiceAccount>> = {
  [VoiceProvider.CLAUDE]: {
    url: CLAUDE_SIGN_IN_URL,
    signedInUrl: CLAUDE_SIGNED_IN_URL,
    session: claudeSession,
    voices: claudeVoices,
    read: fetchClaudeVoices,
    isReadInBrowser: true
  },
  [VoiceProvider.GOOGLE]: {
    url: GOOGLE_SIGN_IN_URL,
    signedInUrl: GEMINI_URL,
    session: googleSession,
    voices: googleVoices,
    read: readGoogleVoices
  },
  [VoiceProvider.CHATGPT]: {
    url: CHATGPT_SIGN_IN_URL,
    signedInUrl: CHATGPT_SIGNED_IN_URL,
    session: chatGptSession,
    voices: chatGptVoices,
    read: fetchChatGptVoices
  }
};

/**
 * Opens the company's own sign-in in a browser window and keeps what its voices need. Every company signs in through the
 * same browser profile, so Google's sign-in made for one is already there for the next.
 */
export async function signInToProvider({ provider, ...options }: SignInRequest) {
  const account = ACCOUNTS[provider];
  try {
    await account?.voices.keep(
      await signInInBrowser({
        ...options,
        ...account
      })
    );
    return { kind: SignInResultKind.SIGNED_IN } satisfies SignInResult;
  } catch (error) {
    return {
      kind: SignInResultKind.FAILED,
      message: translate("sign_in_failed", [errorText(error), PROVIDER_NAMES[provider]])
    } satisfies SignInResult;
  }
}

/**
 * Tells who is signed in to a company: undefined while that is not known, else at once with their initials, and again
 * with their own picture if there is one, once it is loaded.
 */
export async function tellAccount({
  provider,
  onAccount
}: {
  provider: VoiceProvider;
  onAccount: (account: SignedInAccount | undefined) => void;
}) {
  const session = ACCOUNTS[provider]?.session;
  const account = await session?.account();
  const label = account && accountLabel(account);
  if (account === undefined || label === undefined) {
    onAccount(undefined);
    return;
  }

  onAccount({
    label,
    avatar: initialsAvatar(account)
  });
  const avatar = await pictureAvatar(account);
  const isStillTheirs = avatar !== undefined && (await session?.account()) === account;
  if (isStillTheirs) {
    onAccount({
      label,
      avatar
    });
  }
}

/**
 * Lets go of the company's account on this computer: its cookies, the voices that need it and what the sign-in browser
 * holds, so the next sign-in asks who it is. The site itself is told nothing, and the listener's own browser stays as it is.
 */
export async function signOutOfProvider(provider: VoiceProvider) {
  const account = ACCOUNTS[provider];
  try {
    await account?.session.forget();
    await account?.voices.signedOut();
    await forgetSignIns();
    return { kind: SignOutResultKind.SIGNED_OUT } satisfies SignOutResult;
  } catch (error) {
    return {
      kind: SignOutResultKind.FAILED,
      message: translate("voices_sign_out_failed", [errorText(error), PROVIDER_NAMES[provider]])
    } satisfies SignOutResult;
  }
}
