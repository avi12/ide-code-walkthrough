// The listener's accounts at the voices' companies: signing in to them and out, and who reads once a sign-in has expired
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { getLocale, translate } from "@/shared/src/i18n/index.ts";
import {
  DEFAULT_VOICE,
  pickVoice,
  PROVIDER_NAMES,
  SynthesisKind,
  voiceProvider
} from "@/shared/src/narration/index.ts";
import type { NarrationRequest, VoiceProvider } from "@/shared/src/narration/index.ts";
import { SignInResultKind, signInToProvider, signOutOfProvider } from "@/shared/src/node/index.ts";
import type { NarrationService, SignInRequest } from "@/shared/src/node/index.ts";

/** In the name of a Microsoft voice that reads the language of the text, whichever its own is. */
const MULTILINGUAL = "Multilingual";

export function createVoiceAccounts({
  narration,
  notifier,
  signInTo = signInToProvider
}: {
  narration: NarrationService;
  notifier: Pick<HostPorts["notifier"], "offer" | "warn">;
  /** The seam tests fake. */
  signInTo?: typeof signInToProvider;
}) {
  const closing = new AbortController();
  /** The companies whose expired sign-in the listener was told of. */
  const told = new Set<VoiceProvider>();

  async function signIn(request: SignInRequest) {
    const result = await signInTo(request);
    told.delete(request.provider);
    narration.forgetClips(request.provider);
    return result;
  }

  async function signInAgain(provider: VoiceProvider) {
    const result = await signIn({
      provider,
      signal: closing.signal
    });
    const isWorthTelling = result.kind === SignInResultKind.FAILED && !closing.signal.aborted;
    if (isWorthTelling) {
      notifier.warn(result.message);
    }
  }

  /** Once for each sign-in that expires, not at every step. */
  function tellExpired({ provider, reason }: { provider: VoiceProvider; reason: string }) {
    if (told.has(provider)) {
      return;
    }

    told.add(provider);
    notifier.offer({
      message: translate("voices_stand_in", reason),
      action: translate("sign_in", PROVIDER_NAMES[provider]),
      run() {
        void signInAgain(provider);
      }
    });
  }

  /** A Microsoft voice, which needs no account. The voice it stands in for may have read any language. */
  async function standIn() {
    const { voices } = await narration.voices();
    return pickVoice({
      voices: voices.filter(({ shortName }) => shortName.includes(MULTILINGUAL)),
      locale: getLocale(),
      preferredVoice: DEFAULT_VOICE
    });
  }

  return {
    signIn,
    /** Lets go of a company's account on this computer. */
    async signOut(provider: VoiceProvider) {
      const result = await signOutOfProvider(provider);
      narration.forgetClips(provider);
      return result;
    },
    /**
     * Reads a text in the voice the listener picked. Once the sign-in of that voice has expired, and only then, a
     * Microsoft voice reads in its place, and the listener is told.
     */
    async narrate(request: NarrationRequest) {
      const outcome = await narration.narrate(request);
      if (outcome.kind !== SynthesisKind.SIGN_IN_EXPIRED) {
        return outcome;
      }

      tellExpired({
        provider: voiceProvider(request.voice),
        reason: outcome.reason
      });
      return narration.narrate({
        ...request,
        voice: await standIn()
      });
    },
    /** Ends a sign-in still going on, and closes its window. */
    dispose() {
      closing.abort();
    }
  };
}
