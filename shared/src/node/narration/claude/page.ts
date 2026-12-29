// Claude's side of the narration: the speech service behind claude.ai's Read aloud, asked from a page of claude.ai, so
// that the browser adds the sign-in and carries its own fingerprint (claude.ai answers a bare request with a robot
// check). Nothing here reads a cookie, changes a setting or sends a chat. Ported from avi/reverse-engineer-edge-tts and
// avi/edge-plus (split-core/src/claude).
import { setTimeout as sleep } from "node:timers/promises";

import { z } from "zod";

import type { Devtools } from "@/shared/src/node/copilot/page/devtools.ts";
import { openTab } from "@/shared/src/node/copilot/page/tab.ts";

import { CLAUDE_HOST, CLAUDE_ORIGIN } from "./constants.ts";

/** A page of the site that is nothing but text, so it is there at once and the fetches below are same-origin. */
const PLAIN_PAGE_URL = `${CLAUDE_ORIGIN}/robots.txt`;
const OPEN_TIMEOUT_MS = 20_000;
const STEP_MS = 100;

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

const listedVoiceSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  gender: z.string().optional().catch(undefined)
});
const listedLanguageSchema = z.object({
  code: z.string(),
  voices: z.array(listedVoiceSchema.nullable().catch(null))
});
const answerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(ClaudeAnswerKind.VOICES),
    languages: z.array(listedLanguageSchema.nullable().catch(null))
  }),
  z.object({
    kind: z.literal(ClaudeAnswerKind.SPOKEN),
    /** The Opus packets of the clip, each in base64; empty when the service gave no sound. */
    packets: z.array(z.string()),
    closeCode: z.number(),
    /** A text frame that is not the one saying the clip is complete; its presence means the service refused the text. */
    message: z.string().optional()
  }),
  z.object({ kind: z.literal(ClaudeAnswerKind.SIGNED_OUT) }),
  z.object({ kind: z.literal(ClaudeAnswerKind.CHALLENGED) }),
  z.object({ kind: z.literal(ClaudeAnswerKind.SEVERAL_ORGANIZATIONS) }),
  z.object({ kind: z.literal(ClaudeAnswerKind.REFUSED) }),
  z.object({
    kind: z.literal(ClaudeAnswerKind.FAILED),
    reason: z.string()
  })
]);
export type ClaudeAnswer = z.infer<typeof answerSchema>;

/** Which voices the account is offered, or one text read in one of them. */
export type ClaudeRequest =
  | { readonly kind: "voices" }
  | {
      readonly kind: "speak";
      readonly voice: string;
      readonly text: string;
    };

/**
 * Runs in a claude.ai page. It finds the organization that chats, then either reads the voices its apps are told of, or
 * opens the speech socket for one text and gathers the clip. The network code adds the cookies; nothing here reads them.
 */
function askScript(request: ClaudeRequest) {
  return `(async () => {
    const K = ${JSON.stringify(ClaudeAnswerKind)};
    const signal = AbortSignal.timeout(30000);
    const challenged = response => response.headers.has("cf-mitigated");
    try {
      const organizations = await fetch("/api/organizations", { credentials: "include", signal });
      if (!organizations.ok) {
        if (challenged(organizations)) return { kind: K.CHALLENGED };
        return [401, 403].includes(organizations.status) ? { kind: K.SIGNED_OUT } : { kind: K.REFUSED };
      }
      const chatting = (await organizations.json()).filter(entry => (entry.capabilities || []).includes("chat"));
      let organization;
      if (chatting.length === 0) return { kind: K.REFUSED };
      else if (chatting.length === 1) organization = chatting[0].uuid;
      else {
        // With several, only the cookie claude.ai keeps says which is in use: a text must not go out under a guess
        const selected = (document.cookie.split("; ").find(part => part.startsWith("lastActiveOrg=")) || "").split("=")[1];
        if (!selected || !chatting.some(entry => entry.uuid === selected)) return { kind: K.SEVERAL_ORGANIZATIONS };
        organization = selected;
      }
      const request = ${JSON.stringify(request)};
      if (request.kind === "voices") {
        const query = new URLSearchParams({ statsig_hashing_algorithm: "djb2", growthbook_format: "sdk", include_system_prompts: "false" });
        const started = await fetch("/edge-api/bootstrap/" + organization + "/app_start?" + query, { credentials: "include", signal });
        if (!started.ok) return challenged(started) ? { kind: K.CHALLENGED } : { kind: K.FAILED, reason: "app_start " + started.status };
        const bootstrap = await started.json();
        const setting = ((bootstrap.org_growthbook || {}).features || {})["3144359428"] || {};
        const forced = (setting.rules || []).find(rule => "force" in rule);
        const value = forced ? forced.force : setting.defaultValue;
        const languages = ((value || {}).speech_input || {}).supported_languages || [];
        return { kind: K.VOICES, languages: languages.map(language => ({
          code: language.code,
          voices: (language.voices || []).map(voice => ({ id: voice.id, displayName: voice.display_name, gender: voice.gender }))
        })) };
      }
      const connect = isBackendNamed => new Promise(resolve => {
        const url = new URL("/api/ws/text_to_speech/text_stream", location.origin);
        url.protocol = "wss:";
        url.search = new URLSearchParams(Object.assign(
          { output_format: "opus_48000_32", voice: request.voice, tts_speed: "1.00", client_platform: "web_claude_ai", organization_uuid: organization },
          isBackendNamed ? { speech_backend: "claudeai-speech" } : {}
        ));
        const socket = new WebSocket(url.href);
        socket.binaryType = "arraybuffer";
        const packets = [];
        let message, hasSound = false;
        socket.onopen = () => { socket.send(JSON.stringify({ type: "text_chunk", text: request.text })); socket.send(JSON.stringify({ type: "close_stream" })); };
        socket.onmessage = event => {
          if (typeof event.data === "string") { if (JSON.parse(event.data).type !== "SpeechComplete") message = event.data; }
          else { hasSound = true; packets.push(btoa(String.fromCharCode.apply(null, new Uint8Array(event.data)))); }
        };
        socket.onclose = event => resolve({ closeCode: event.code, packets, message, hasSound });
        socket.onerror = () => {};
      });
      // The page asks again without naming the backend when the service does not know the one it named
      let outcome = await connect(true);
      if (outcome.closeCode === 4421 && !outcome.hasSound) outcome = await connect(false);
      return { kind: K.SPOKEN, packets: outcome.packets, closeCode: outcome.closeCode, message: outcome.message };
    } catch (error) {
      return { kind: K.FAILED, reason: String((error && error.message) || error) };
    }
  })()`;
}

/** Opens a claude.ai page and runs `request` in it. */
export async function askClaude({ devtools, request }: { devtools: Devtools; request: ClaudeRequest }) {
  const tab = await openTab({
    devtools,
    url: PLAIN_PAGE_URL
  });
  try {
    const deadline = Date.now() + OPEN_TIMEOUT_MS;
    while ((await tab.evaluate("location.host").catch(() => {})) !== CLAUDE_HOST) {
      if (Date.now() > deadline) {
        throw new Error(`${CLAUDE_HOST} did not open`);
      }

      await sleep(STEP_MS);
    }
    return answerSchema.parse(await tab.evaluate(askScript(request)));
  } finally {
    await tab.close();
  }
}
