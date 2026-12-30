// Claude's side of the narration: the speech service behind claude.ai's Read aloud, asked over HTTPS and a socket with
// the listener's own sign-in. Nothing here changes a setting or sends a chat, and a check for robots is reported, never
// worked around. Ported from avi/reverse-engineer-edge-tts and avi/edge-plus (split-core/src/claude).
import { z } from "zod";

import { HttpStatus, isRobotCheck } from "@/shared/src/agent/api/transports/http.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { languageTagSchema } from "@/shared/src/narration/speech/types.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { createSiteSession } from "@/shared/src/node/narration/site/site-session.ts";
import type { SiteSession } from "@/shared/src/node/narration/site/site-session.ts";
import { converse, NORMAL_CLOSE_CODE } from "@/shared/src/node/narration/speech-socket.ts";
import type { OpenSocket } from "@/shared/src/node/narration/speech-socket.ts";
import { ChunkOutcomeKind, failedAttempt } from "@/shared/src/node/narration/voice-client.ts";
import { listOf, serverVoiceIdSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import type { ServerVoiceId } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

import { CLAUDE_ORIGIN } from "./constants.ts";

const ORGANIZATIONS_PATH = "/api/organizations";
const SPEECH_PATH = "/api/ws/text_to_speech/text_stream";
const CHAT_CAPABILITY = "chat";
/** The cookie claude.ai keeps the organization in use in. */
const ORGANIZATION_COOKIE = "lastActiveOrg";
/** What the setting that holds the voices is called in the hashed list of the app's settings. */
const VOICES_SETTING = "3144359428";
const SPEECH_COMPLETE = "SpeechComplete";
/** What an answer to a sign-in that has ended says. */
const ENDED_SESSION = "account_session_invalid";
const SILENCE_MS = 30_000;
/** The service does not know the backend it was told to use. */
const UNKNOWN_BACKEND_CLOSE_CODE = 4421;
/** What a socket that was turned down, or broke, reports. */
const ABNORMAL_CLOSE_CODE = 1006;

export const ClaudeRequestKind = {
  VOICES: "voices",
  SPEAK: "speak"
} as const;

export const ClaudeAnswerKind = {
  VOICES: "voices",
  SPOKEN: "spoken",
  SIGNED_OUT: "signedOut",
  /** The site asked for a check that no robot is calling, which is never answered or worked around. */
  CHALLENGED: "challenged",
  /** Signed in, but to an account with more than one organization that chats and none marked the one in use. */
  SEVERAL_ORGANIZATIONS: "severalOrganizations",
  /** Signed in to an account that cannot chat, so it has no voices. */
  REFUSED: "refused",
  FAILED: "failed"
} as const;

/** Whom claude.ai answers for. It is put into addresses, so it is checked wherever it comes from. */
const organizationIdSchema = z.guid().brand<"OrganizationId">();
type OrganizationId = z.infer<typeof organizationIdSchema>;

const organizationsSchema = z.array(
  z.object({
    uuid: organizationIdSchema,
    capabilities: z.array(z.string()).catch([])
  })
);
const listedVoiceSchema = z
  .object({
    id: serverVoiceIdSchema,
    display_name: z.string(),
    gender: z.string().optional().catch(undefined)
  })
  .transform(({ id, display_name: displayName, gender }) => ({
    id,
    displayName,
    gender
  }));
const listedLanguageSchema = z.object({
  code: languageTagSchema,
  voices: listOf(listedVoiceSchema).catch([])
});
export type ListedLanguage = z.infer<typeof listedLanguageSchema>;

const voicesSettingSchema = z.object({
  speech_input: z.object({ supported_languages: listOf(listedLanguageSchema) })
});
const settingSchema = z.object({
  rules: z.array(z.object({ force: z.unknown() })).catch([]),
  defaultValue: z.unknown()
});
const startSchema = z.object({ org_growthbook: z.object({ features: z.record(z.string(), z.unknown()) }) });
const serverMessageSchema = z.object({ type: z.string() });

export type ClaudeAnswer =
  | {
      readonly kind: typeof ClaudeAnswerKind.VOICES;
      readonly languages: readonly ListedLanguage[];
    }
  | {
      readonly kind: typeof ClaudeAnswerKind.SPOKEN;
      /** The Opus packets of the clip; empty when the service gave no sound. */
      readonly packets: Uint8Array[];
      readonly closeCode: number;
      /** A text frame that is not the one saying the clip is complete: the service refused the text. */
      readonly message?: string;
    }
  | {
      readonly kind:
        | typeof ClaudeAnswerKind.SIGNED_OUT
        | typeof ClaudeAnswerKind.CHALLENGED
        | typeof ClaudeAnswerKind.SEVERAL_ORGANIZATIONS
        | typeof ClaudeAnswerKind.REFUSED;
    }
  | {
      readonly kind: typeof ClaudeAnswerKind.FAILED;
      readonly reason: string;
    };

/** Which voices the account is offered, or one text read in one of them. */
export type ClaudeRequest =
  | { readonly kind: typeof ClaudeRequestKind.VOICES }
  | {
      readonly kind: typeof ClaudeRequestKind.SPEAK;
      readonly voice: ServerVoiceId;
      readonly text: string;
    };

/** The one sign-in of this process. */
export const claudeSession = createSiteSession({
  provider: VoiceProvider.CLAUDE,
  origin: CLAUDE_ORIGIN
});

/** Why claude.ai did not do what it was asked; undefined when it did. */
async function refusalOf({ session, response }: { session: SiteSession; response: Response | undefined }) {
  if (response === undefined) {
    return { kind: ClaudeAnswerKind.SIGNED_OUT } satisfies ClaudeAnswer;
  }

  if (response.ok) {
    return undefined;
  }

  if (isRobotCheck(response)) {
    return { kind: ClaudeAnswerKind.CHALLENGED } satisfies ClaudeAnswer;
  }

  const isSignedOut = response.status === HttpStatus.UNAUTHORIZED || (await response.text()).includes(ENDED_SESSION);
  if (isSignedOut) {
    // The sign-in is no longer good: without it, the settings offer to sign in again
    await session.forget();
    return { kind: ClaudeAnswerKind.SIGNED_OUT } satisfies ClaudeAnswer;
  }

  return {
    kind: ClaudeAnswerKind.FAILED,
    reason: `status ${response.status}`
  } satisfies ClaudeAnswer;
}

/** The organization in use, by the site's own cookie; without one, the only one that chats, and none is guessed. */
async function findOrganization(session: SiteSession) {
  const { data: active } = organizationIdSchema.safeParse(await session.cookie(ORGANIZATION_COOKIE));
  if (active !== undefined) {
    return active;
  }

  const response = await session.request({ path: ORGANIZATIONS_PATH });
  const refusal = await refusalOf({
    session,
    response
  });
  if (refusal !== undefined) {
    return refusal;
  }

  const organizations = organizationsSchema.parse(await response?.json());
  const chatting = organizations.filter(({ capabilities }) => capabilities.includes(CHAT_CAPABILITY));
  const [first] = chatting;
  if (first === undefined) {
    return { kind: ClaudeAnswerKind.REFUSED } satisfies ClaudeAnswer;
  }

  return chatting.length === 1 ? first.uuid : ({ kind: ClaudeAnswerKind.SEVERAL_ORGANIZATIONS } satisfies ClaudeAnswer);
}

/** The voices in what claude.ai tells its apps as they start. */
function languagesIn(start: unknown) {
  const features = startSchema.safeParse(start).data?.org_growthbook.features;
  const setting = settingSchema.safeParse(features?.[VOICES_SETTING]).data;
  const forced = setting?.rules.find(({ force }) => force !== undefined)?.force;
  return voicesSettingSchema.safeParse(forced ?? setting?.defaultValue).data?.speech_input.supported_languages ?? [];
}

async function listVoices({ session, organization }: { session: SiteSession; organization: OrganizationId }) {
  const query = new URLSearchParams([
    ["statsig_hashing_algorithm", "djb2"],
    ["growthbook_format", "sdk"],
    ["include_system_prompts", "false"]
  ]);
  const response = await session.request({ path: `/edge-api/bootstrap/${organization}/app_start?${query}` });
  const refusal = await refusalOf({
    session,
    response
  });
  return (refusal ?? {
    kind: ClaudeAnswerKind.VOICES,
    languages: languagesIn(await response?.json())
  }) satisfies ClaudeAnswer;
}

interface Speech {
  readonly session: SiteSession;
  readonly organization: OrganizationId;
  readonly voice: ServerVoiceId;
  readonly text: string;
  readonly openSocket: OpenSocket | undefined;
}

/** Holds one text's conversation on a socket of its own. */
async function speakOnce({
  session,
  organization,
  voice,
  text,
  openSocket,
  isBackendNamed
}: Speech & { isBackendNamed: boolean }) {
  const headers = await session.headers();
  if (headers === undefined) {
    return { kind: ClaudeAnswerKind.SIGNED_OUT } satisfies ClaudeAnswer;
  }

  const query = new URLSearchParams([
    ["output_format", "opus_48000_32"],
    ["voice", voice],
    ["tts_speed", "1.00"],
    ["client_platform", "web_claude_ai"],
    ["organization_uuid", organization]
  ]);
  if (isBackendNamed) {
    query.set("speech_backend", "claudeai-speech");
  }

  const target = `${SPEECH_PATH}?${query}`;
  const url = new URL(target, session.origin);
  url.protocol = "wss:";
  const packets: Uint8Array[] = [];
  let message: string | undefined;
  let closeCode = ABNORMAL_CLOSE_CODE;
  const failure = await converse({
    url: url.href,
    headers,
    openSocket,
    silenceMs: SILENCE_MS,
    isSilenceWatchedThroughout: true,
    silent: failedAttempt({ reason: translate("narration_claude_silent") }),
    unreachable: translate("narration_claude_closed", ABNORMAL_CLOSE_CODE),
    cancelled: translate("narration_claude_silent"),
    createConversation: end => ({
      requests: () => [
        JSON.stringify({
          type: "text_chunk",
          text
        }),
        JSON.stringify({ type: "close_stream" })
      ],
      onText(data) {
        const isComplete = serverMessageSchema.safeParse(parseJson(data)).data?.type === SPEECH_COMPLETE;
        if (!isComplete) {
          message = data;
          return;
        }

        // The service would hold the socket for five more seconds, with nothing left to send
        closeCode = NORMAL_CLOSE_CODE;
        end();
      },
      onBinary(data) {
        packets.push(data);
      },
      onClose(code) {
        closeCode = code;
        end();
      }
    })
  });
  if (failure === undefined) {
    return {
      kind: ClaudeAnswerKind.SPOKEN,
      packets,
      closeCode,
      ...(message === undefined ? {} : { message })
    } satisfies ClaudeAnswer;
  }

  // A socket that is turned down does not say why, and the same address asked plainly does
  const refusal = failure.isDropped
    ? await refusalOf({
        session,
        response: await session.request({ path: target })
      })
    : undefined;
  if (refusal?.kind === ClaudeAnswerKind.CHALLENGED) {
    // The socket takes a good sign-in and meets any other with this check, so a new one is what may help
    await session.forget();
  }

  const isExplained = refusal !== undefined && refusal.kind !== ClaudeAnswerKind.FAILED;
  if (isExplained) {
    return refusal;
  }

  return {
    kind: ClaudeAnswerKind.FAILED,
    reason: failure.outcome.kind === ChunkOutcomeKind.SPOKEN ? "" : failure.outcome.reason
  } satisfies ClaudeAnswer;
}

async function speak(speech: Speech) {
  const answer = await speakOnce({
    ...speech,
    isBackendNamed: true
  });
  // The site asks again without naming the backend when the service does not know the one it named
  const isBackendUnknown =
    answer.kind === ClaudeAnswerKind.SPOKEN &&
    answer.closeCode === UNKNOWN_BACKEND_CLOSE_CODE &&
    answer.packets.length === 0;
  return isBackendUnknown
    ? speakOnce({
        ...speech,
        isBackendNamed: false
      })
    : answer;
}

/** Asks claude.ai for the voices of the signed-in account, or for one text read in one of them. */
export async function askClaude({
  request,
  session = claudeSession,
  openSocket
}: {
  request: ClaudeRequest;
  session?: SiteSession;
  /** The seam tests fake. */
  openSocket?: OpenSocket;
}) {
  const organization = await findOrganization(session);
  if (typeof organization !== "string") {
    return organization;
  }

  return request.kind === ClaudeRequestKind.VOICES
    ? listVoices({
        session,
        organization
      })
    : speak({
        session,
        organization,
        voice: request.voice,
        text: request.text,
        openSocket
      });
}
