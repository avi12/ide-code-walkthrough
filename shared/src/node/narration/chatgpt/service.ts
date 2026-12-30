// ChatGPT's side of the narration: the service behind the Read aloud button of chatgpt.com, asked over HTTPS with the
// listener's own sign-in. It is private and can change at any time. Ported from avi/edge-plus (split-core/src/chatgpt)
import { z } from "zod";

import { HttpStatus, isRobotCheck } from "@/shared/src/agent/api/transports/http.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { siteAccountSchema } from "@/shared/src/node/narration/site/account/site-account.ts";
import type { SiteAccount } from "@/shared/src/node/narration/site/account/site-account.ts";
import { createSiteSession } from "@/shared/src/node/narration/site/site-session.ts";
import type { SiteRequest, SiteSession } from "@/shared/src/node/narration/site/site-session.ts";
import { listOf, serverVoiceIdSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import type { ServerVoiceId } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

const CHATGPT_ORIGIN = "https://chatgpt.com";
export const CHATGPT_SIGN_IN_URL = `${CHATGPT_ORIGIN}/auth/login`;
/** Where OpenAI sends a finished sign-in back to. The page after it proves nothing: ChatGPT shows it to anybody. */
export const CHATGPT_SIGNED_IN_URL = `${CHATGPT_ORIGIN}/api/auth/callback/openai?code=`;

const ServicePath = {
  SESSION: "/api/auth/session",
  PROFILE: "/backend-api/me",
  VOICES: "/backend-api/settings/voices",
  SETTING: "/backend-api/settings/account_user_setting",
  SPEECH: "/backend-api/read-aloud/synthesize?format=mp3"
} as const;

export const AnswerKind = {
  ANSWERED: "answered",
  SIGNED_OUT: "signedOut",
  FAILED: "failed"
} as const;

const accessSchema = z.object({
  accessToken: z.string().min(1),
  user: siteAccountSchema.optional().catch(undefined)
});
const profileSchema = siteAccountSchema.pick({ picture: true });
const listedVoiceSchema = z.object({
  voice: serverVoiceIdSchema,
  name: z.string().trim().min(1),
  description: z.string().optional().catch(undefined),
  accent: z.string().optional().catch(undefined)
});
const voiceListSchema = z.object({
  /** The voice the account reads in now. */
  selected: serverVoiceIdSchema,
  voices: listOf(listedVoiceSchema)
});

export type ChatGptAnswer =
  | {
      readonly kind: typeof AnswerKind.ANSWERED;
      /** Every voice the account offers; one is used by switching the account to it. */
      readonly voices: readonly z.infer<typeof listedVoiceSchema>[];
      /** The one the account reads in, now that this was asked. */
      readonly accountVoice: ServerVoiceId;
      /** The text as mp3; absent when none was given. */
      readonly audio?: Uint8Array;
    }
  | { readonly kind: typeof AnswerKind.SIGNED_OUT }
  | {
      readonly kind: typeof AnswerKind.FAILED;
      readonly reason: string;
    };

export interface ChatGptRequest {
  /** Absent when only the voices are wanted. */
  readonly text?: string;
  /** The voice to set in the account first, if ChatGPT still has it; absent to leave the account as it is. */
  readonly voice?: ServerVoiceId;
}

/** The one sign-in of this process. */
export const chatGptSession = createSiteSession({
  provider: VoiceProvider.CHATGPT,
  origin: CHATGPT_ORIGIN,
  readAccount: readChatGptAccount
});

/** The service did not do what it was asked: how `askChatGpt` answers then. */
class Refusal extends Error {
  readonly answer: Exclude<ChatGptAnswer, { kind: typeof AnswerKind.ANSWERED }>;

  constructor(answer: Refusal["answer"]) {
    super(answer.kind);
    this.answer = answer;
  }
}

/** The answer to a request the service took; anything else is thrown as a `Refusal`. */
async function accepted({ session, request }: { session: SiteSession; request: SiteRequest }) {
  const response = await session.request(request);
  const isSignedOut = response === undefined || response.status === HttpStatus.UNAUTHORIZED;
  if (isSignedOut) {
    throw new Refusal({ kind: AnswerKind.SIGNED_OUT });
  }

  if (!response.ok) {
    throw new Refusal({
      kind: AnswerKind.FAILED,
      reason: isRobotCheck(response) ? translate("voices_robot_check") : `status ${response.status}`
    });
  }

  return response;
}

/** What the sign-in gives: the key every other request carries, and whose it is. */
async function access(session: SiteSession) {
  const response = await accepted({
    session,
    request: {
      path: ServicePath.SESSION
    }
  });
  const { data: granted } = accessSchema.safeParse(await response.json());
  if (granted === undefined) {
    throw new Refusal({ kind: AnswerKind.SIGNED_OUT });
  }

  return {
    authorization: {
      Authorization: `Bearer ${granted.accessToken}`
    },
    user: granted.user
  };
}

/** Who is signed in. Only the account's profile has its picture, and without that the name is as good. */
export async function readChatGptAccount(session: SiteSession) {
  const { authorization, user } = await access(session);
  if (user === undefined) {
    return undefined;
  }

  const profile = await accepted({
    session,
    request: {
      path: ServicePath.PROFILE,
      headers: authorization
    }
  })
    .then(async response => profileSchema.parse(await response.json()))
    .catch(() => {});
  return {
    ...user,
    picture: profile?.picture
  } satisfies SiteAccount;
}

async function askAccepted({ session, text, voice }: ChatGptRequest & { session: SiteSession }) {
  const { authorization } = await access(session);
  const list = await accepted({
    session,
    request: {
      path: ServicePath.VOICES,
      headers: authorization
    }
  });
  const { selected, voices } = voiceListSchema.parse(await list.json());
  // One that ChatGPT dropped since it was picked gives way to the account's own, and nothing is set
  const accountVoice = voices.find(listed => listed.voice === voice)?.voice ?? selected;
  if (accountVoice !== selected) {
    const query = new URLSearchParams({
      feature: "voice_name",
      value: accountVoice
    });
    await accepted({
      session,
      request: {
        path: `${ServicePath.SETTING}?${query}`,
        method: "PATCH",
        headers: authorization
      }
    });
  }

  if (text === undefined) {
    return {
      kind: AnswerKind.ANSWERED,
      voices,
      accountVoice
    } satisfies ChatGptAnswer;
  }

  const speech = await accepted({
    session,
    request: {
      path: ServicePath.SPEECH,
      method: "POST",
      headers: {
        ...authorization,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ text })
    }
  });
  return {
    kind: AnswerKind.ANSWERED,
    voices,
    accountVoice,
    audio: new Uint8Array(await speech.arrayBuffer())
  } satisfies ChatGptAnswer;
}

/**
 * The account's voices, and `text` read in `voice` or, without one, in the voice the account has. The service has no
 * per-text voice, so a picked voice is set in the account first, and only when it is another one; that switch changes the
 * voice across all of ChatGPT, which is why the listener chose it here.
 */
export async function askChatGpt({
  session = chatGptSession,
  ...request
}: ChatGptRequest & { session?: SiteSession } = {}) {
  try {
    return (await askAccepted({
      ...request,
      session
    })) satisfies ChatGptAnswer;
  } catch (error) {
    if (!(error instanceof Refusal)) {
      throw error;
    }

    if (error.answer.kind === AnswerKind.SIGNED_OUT) {
      // The sign-in is no longer good: without it, the settings offer to sign in again
      await session.forget();
    }

    return error.answer satisfies ChatGptAnswer;
  }
}
