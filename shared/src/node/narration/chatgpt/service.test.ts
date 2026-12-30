import { describe, expect, it } from "vitest";

import { serverVoiceIdSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import { fakeSession } from "@/shared/src/testing/fake-session.ts";

import { AnswerKind, askChatGpt } from "./service.ts";

const VOICES = {
  selected: "cove",
  voices: [
    {
      voice: "cove",
      name: "Cove"
    },
    {
      voice: "glimmer",
      name: "Sol"
    }
  ]
};
const NAMELESS = { voice: "ember" };

function chatGpt({
  access = { accessToken: "key" },
  speech = () => new Response("mp3")
}: {
  access?: object;
  speech?: () => Response;
} = {}) {
  return fakeSession({
    answer({ path }) {
      if (path.startsWith("/api/auth/session")) {
        return Response.json(access);
      }

      return path.includes("synthesize")
        ? speech()
        : Response.json({
            ...VOICES,
            voices: [...VOICES.voices, NAMELESS]
          });
    }
  });
}

function namesOf(asked: ReturnType<typeof chatGpt>["asked"]) {
  return asked.map(({ method = "GET", path }) => `${method} ${path}`);
}

describe("asking ChatGPT over HTTPS", () => {
  it("lists the named voices with the key of the sign-in, and changes nothing", async () => {
    const { session, asked } = chatGpt();
    expect(await askChatGpt({ session })).toEqual({
      kind: AnswerKind.ANSWERED,
      voices: VOICES.voices,
      accountVoice: "cove"
    });
    expect(namesOf(asked)).toEqual(["GET /api/auth/session", "GET /backend-api/settings/voices"]);
    expect(asked[1]?.headers).toEqual({ Authorization: "Bearer key" });
  });

  it("switches the account only for another voice than the one it reads in", async () => {
    const same = chatGpt();
    await askChatGpt({
      session: same.session,
      text: "Hi",
      voice: serverVoiceIdSchema.parse("cove")
    });
    expect(namesOf(same.asked).some(name => name.startsWith("PATCH"))).toBe(false);
    const other = chatGpt();
    const answer = await askChatGpt({
      session: other.session,
      text: "Hi",
      voice: serverVoiceIdSchema.parse("glimmer")
    });
    expect(namesOf(other.asked).slice(2)).toEqual([
      "PATCH /backend-api/settings/account_user_setting?feature=voice_name&value=glimmer",
      "POST /backend-api/read-aloud/synthesize?format=mp3"
    ]);
    expect(answer).toMatchObject({
      accountVoice: "glimmer",
      audio: new TextEncoder().encode("mp3")
    });
    const unnamed = chatGpt();
    await askChatGpt({
      session: unnamed.session,
      text: "Hi"
    });
    expect(namesOf(unnamed.asked).some(name => name.startsWith("PATCH"))).toBe(false);
  });

  it("reads in the account's own voice when the picked one is gone, and sets nothing", async () => {
    const { session, asked } = chatGpt();
    const answer = await askChatGpt({
      session,
      text: "Hi",
      voice: serverVoiceIdSchema.parse("retired")
    });
    expect(namesOf(asked).slice(2)).toEqual(["POST /backend-api/read-aloud/synthesize?format=mp3"]);
    expect(answer).toMatchObject({ accountVoice: "cove" });
  });

  it("drops a sign-in that is no longer good, and keeps it when only the request failed", async () => {
    const ended = chatGpt({
      access: {}
    });
    expect(await askChatGpt({ session: ended.session })).toEqual({ kind: AnswerKind.SIGNED_OUT });
    expect(await ended.session.isSignedIn()).toBe(false);
    const busy = chatGpt({ speech: () => new Response("", { status: 429 }) });
    expect(
      await askChatGpt({
        session: busy.session,
        text: "Hi"
      })
    ).toEqual({
      kind: AnswerKind.FAILED,
      reason: "status 429"
    });
    expect(await busy.session.isSignedIn()).toBe(true);
  });
});
