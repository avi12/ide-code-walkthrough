import { describe, expect, it } from "vitest";

import type { OpenSocket, SocketHandlers, SpeechSocket } from "@/shared/src/node/narration/speech-socket.ts";
import { serverVoiceIdSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import { fakeSession } from "@/shared/src/testing/fake-session.ts";

import { askClaudeForVoices, askClaudeToSpeak, ClaudeAnswerKind, readClaudeAccount } from "./service.ts";

const ORGANIZATION = "3f0c2b9e-6a51-4c1d-9b7e-2d8f5a604c13";
const ACTIVE_ORGANIZATION = "b81d4fae-7dec-41d0-a765-00a0c91e6bf6";
const speech = {
  voice: serverVoiceIdSchema.parse("airy"),
  text: "Hello"
};
const CHATTING = {
  uuid: ORGANIZATION,
  capabilities: ["chat"]
};
const START = {
  org_growthbook: {
    features: {
      "3144359428": {
        rules: [
          {
            condition: {}
          }
        ],
        defaultValue: {
          speech_input: {
            supported_languages: [
              {
                code: "en",
                voices: [
                  {
                    id: "airy",
                    display_name: "Airy",
                    gender: "female"
                  },
                  {
                    id: "../airy",
                    display_name: "No id of a voice"
                  }
                ]
              },
              {
                code: "no language",
                voices: []
              }
            ]
          }
        }
      }
    }
  }
};

function claude({
  cookies = {},
  socketPath = () => new Response("", { status: 400 })
}: {
  cookies?: Readonly<Record<string, string>>;
  socketPath?: () => Response;
} = {}) {
  return fakeSession({
    cookies,
    answer({ path }) {
      if (path === "/api/organizations") {
        return Response.json([CHATTING]);
      }

      return path.startsWith("/api/ws/") ? socketPath() : Response.json(START);
    }
  });
}

/** A socket that, once opened, does what `act` says; each address it was opened at is kept. */
function socketThat(act: (handlers: SocketHandlers) => void) {
  const urls: URL[] = [];
  function openSocket({ url, handlers }: Parameters<OpenSocket>[0]) {
    urls.push(new URL(url));
    queueMicrotask(() => act(handlers));
    return {
      send() {},
      close() {}
    } satisfies SpeechSocket;
  }
  return {
    openSocket,
    urls
  };
}

describe("asking Claude over HTTPS", () => {
  it("reads whose account it is, and answers nobody to a check for robots", async () => {
    const { session: signedIn, asked } = fakeSession({
      answer: () =>
        Response.json({
          email_address: "ada@example.com",
          full_name: "Ada Vale"
        })
    });
    expect(await readClaudeAccount(signedIn)).toEqual({ name: "Ada Vale" });
    expect(asked).toEqual([{ path: "/api/account" }]);
    const { session } = fakeSession({
      answer: () =>
        new Response("", {
          status: 403,
          headers: {
            "cf-mitigated": "challenge"
          }
        })
    });
    expect(await readClaudeAccount(session)).toBeUndefined();
  });

  it("reads the voices from what claude.ai tells its apps, without the entries of another shape", async () => {
    const { session } = claude();
    expect(await askClaudeForVoices(session)).toEqual({
      kind: ClaudeAnswerKind.VOICES,
      languages: [
        {
          code: "en",
          voices: [
            {
              id: "airy",
              displayName: "Airy",
              gender: "female"
            }
          ]
        }
      ]
    });
  });

  it("gathers a clip from the socket, for the organization in use", async () => {
    const { session, asked } = claude({
      cookies: {
        lastActiveOrg: ACTIVE_ORGANIZATION
      }
    });
    const { openSocket, urls } = socketThat(handlers => {
      handlers.onOpen();
      handlers.onBinary(new Uint8Array([1]));
      handlers.onText(JSON.stringify({ type: "SpeechComplete" }));
    });
    expect(
      await askClaudeToSpeak({
        ...speech,
        session,
        openSocket
      })
    ).toEqual({
      kind: ClaudeAnswerKind.SPOKEN,
      packets: [new Uint8Array([1])],
      closeCode: 1000
    });
    expect(urls[0]?.protocol).toBe("wss:");
    expect(urls[0]?.searchParams.get("organization_uuid")).toBe(ACTIVE_ORGANIZATION);
    expect(asked).toEqual([]);
  });

  it("asks for the organization when the cookie holds none", async () => {
    const { session, asked } = claude({
      cookies: {
        lastActiveOrg: "../settings"
      }
    });
    await askClaudeForVoices(session);
    expect(asked.map(({ path }) => path.split("?")[0])).toEqual([
      "/api/organizations",
      `/edge-api/bootstrap/${ORGANIZATION}/app_start`
    ]);
  });

  it("asks again without naming a backend the service does not know", async () => {
    const { openSocket, urls } = socketThat(handlers => handlers.onClose(4421));
    await askClaudeToSpeak({
      ...speech,
      session: claude().session,
      openSocket
    });
    expect(urls.map(url => url.searchParams.has("speech_backend"))).toEqual([true, false]);
  });

  it("says when a turned-down socket is a check for robots, and offers to sign in again", async () => {
    const { session } = claude({
      socketPath: () =>
        new Response("", {
          status: 403,
          headers: {
            "cf-mitigated": "challenge"
          }
        })
    });
    const { openSocket } = socketThat(handlers => handlers.onError());
    expect(
      await askClaudeToSpeak({
        ...speech,
        session,
        openSocket
      })
    ).toEqual({ kind: ClaudeAnswerKind.TURNED_DOWN });
    expect(await session.isSignedIn()).toBe(false);
  });

  it("keeps a sign-in when only the request was refused", async () => {
    const { session } = fakeSession({ answer: () => new Response("{}", { status: 403 }) });
    expect(await askClaudeForVoices(session)).toEqual({
      kind: ClaudeAnswerKind.FAILED,
      reason: "status 403"
    });
    expect(await session.isSignedIn()).toBe(true);
  });

  it("drops a sign-in claude.ai no longer takes", async () => {
    const { session } = fakeSession({
      answer: () => new Response('{"error_code":"account_session_invalid"}', { status: 403 })
    });
    expect(
      await askClaudeToSpeak({
        ...speech,
        session
      })
    ).toEqual({ kind: ClaudeAnswerKind.SIGNED_OUT });
    expect(await session.isSignedIn()).toBe(false);
  });
});
