// ChatGPT's side of the narration: the service behind the Read aloud button of chatgpt.com, asked from a page of it, so
// that the browser adds the sign-in. The access token is read and used inside that page and never leaves it. The service
// is private and can change at any time. Ported from avi/edge-plus (split-core/src/chatgpt)
import { setTimeout as sleep } from "node:timers/promises";

import { z } from "zod";

import { translate } from "@/shared/src/i18n/index.ts";
import type { Devtools } from "@/shared/src/node/copilot/page/devtools.ts";
import { openTab } from "@/shared/src/node/copilot/page/tab.ts";

const CHATGPT_HOST = "chatgpt.com";
const CHATGPT_ORIGIN = `https://${CHATGPT_HOST}`;
export const CHATGPT_SIGN_IN_URL = `${CHATGPT_ORIGIN}/auth/login`;
/** Where OpenAI sends a finished sign-in back to. The page after it proves nothing: ChatGPT shows it to anybody. */
export const CHATGPT_SIGNED_IN_URL = `${CHATGPT_ORIGIN}/api/auth/callback/openai?code=`;
/** A page of the site that is nothing but text, so it is there at once. */
const PLAIN_PAGE_URL = `${CHATGPT_ORIGIN}/robots.txt`;
const OPEN_TIMEOUT_MS = 20_000;
const ANSWER_TIMEOUT_MS = 60_000;
const STEP_MS = 100;

export const AnswerKind = {
  ANSWERED: "answered",
  SIGNED_OUT: "signedOut",
  FAILED: "failed"
} as const;

const listedVoiceSchema = z.object({
  voice: z.string(),
  name: z.string().trim().min(1),
  description: z.string().optional().catch(undefined),
  accent: z.string().optional().catch(undefined)
});
const answerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(AnswerKind.ANSWERED),
    /** The voice set in the account, which every text is read in. */
    voice: listedVoiceSchema.optional().catch(undefined),
    /** The text as mp3, in base64; absent when none was given. */
    audio: z.string().optional()
  }),
  z.object({ kind: z.literal(AnswerKind.SIGNED_OUT) }),
  z.object({
    kind: z.literal(AnswerKind.FAILED),
    reason: z.string()
  })
]);
export type ChatGptAnswer = z.infer<typeof answerSchema>;

/** Runs in the page: which voice the account is set to, and `text` read in it. Nothing in the account is changed. */
function askScript(text: string | undefined) {
  return `(async () => {
    const signal = AbortSignal.timeout(${ANSWER_TIMEOUT_MS});
    const failed = response => response.status === 401
      ? { kind: "${AnswerKind.SIGNED_OUT}" }
      : { kind: "${AnswerKind.FAILED}", reason: response.headers.has("cf-mitigated") ? ${JSON.stringify(translate("voices_robot_check"))} : "status " + response.status };
    try {
      const session = await fetch("/api/auth/session", { cache: "no-store", signal });
      if (!session.ok) return failed(session);
      const token = (await session.json())?.accessToken;
      if (!token) return { kind: "${AnswerKind.SIGNED_OUT}" };
      const ask = (path, options) => fetch("/backend-api" + path, {
        ...options, signal, headers: { ...options?.headers, Authorization: "Bearer " + token }
      });
      const text = ${JSON.stringify(text ?? null)};
      const [listed, spoken] = await Promise.all([
        ask("/settings/voices"),
        text === null ? undefined : ask("/read-aloud/synthesize?format=mp3", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text })
        })
      ]);
      const needed = spoken ?? listed;
      if (!needed.ok) return failed(needed);
      const list = listed.ok ? await listed.json() : undefined;
      const voice = list?.voices?.find(candidate => candidate.voice === list.selected);
      return {
        kind: "${AnswerKind.ANSWERED}",
        voice: voice && { voice: voice.voice, name: voice.name, description: voice.description, accent: voice.accent },
        audio: spoken && await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
          reader.onerror = () => reject(reader.error);
          spoken.blob().then(blob => reader.readAsDataURL(blob), reject);
        })
      };
    } catch (error) {
      return { kind: "${AnswerKind.FAILED}", reason: String(error?.message ?? error) };
    }
  })()`;
}

/** Asks for the account's voice and, with a `text`, for that text read in it. */
export async function askChatGpt({ devtools, text }: { devtools: Devtools; text?: string | undefined }) {
  const tab = await openTab({
    devtools,
    url: PLAIN_PAGE_URL,
    // The site checks for robots, and a check is to be met as what this is, never worked around
    isOpenlyHeadless: true
  });
  const deadline = Date.now() + OPEN_TIMEOUT_MS;
  while ((await tab.evaluate("location.host").catch(() => {})) !== CHATGPT_HOST) {
    if (Date.now() > deadline) {
      throw new Error(`${CHATGPT_HOST} did not open`);
    }

    await sleep(STEP_MS);
  }
  return answerSchema.parse(await tab.evaluate(askScript(text)));
}
