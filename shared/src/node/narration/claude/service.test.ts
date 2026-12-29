import { describe, expect, it } from "vitest";

import type { OpenSocket, SocketHandlers, SpeechSocket } from "@/shared/src/node/narration/speech-socket.ts";
import { fakeSession } from "@/shared/src/testing/fake-session.ts";

import { askClaude, ClaudeAnswerKind } from "./service.ts";
import type { ClaudeRequest } from "./service.ts";

const speakRequest: ClaudeRequest = {
  kind: "speak",
  voice: "airy",
  text: "Hello"
};
const CHATTING = {
  uuid: "org-1",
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
                  }
                ]
              }
            ]
          }
        }
      }
    }
  }
};

function claude({
  organizations = [CHATTING],
  socketPath = () => new Response("", { status: 400 })
}: {
  organizations?: readonly object[];
  socketPath?: () => Response;
} = {}) {
  return fakeSession({
    cookies: {
      lastActiveOrg: "org-2"
    },
    answer({ path }) {
      if (path === "/api/organizations") {
        return Response.json(organizations);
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
  it("reads the voices from what claude.ai tells its apps", async () => {
    const { session } = claude();
    expect(
      await askClaude({
        session,
        request: {
          kind: "voices"
        }
      })
    ).toEqual({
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
    const { session } = claude({
      organizations: [
        CHATTING,
        {
          uuid: "org-2",
          capabilities: ["chat"]
        }
      ]
    });
    const { openSocket, urls } = socketThat(handlers => {
      handlers.onOpen();
      handlers.onBinary(new Uint8Array([1]));
      handlers.onText(JSON.stringify({ type: "SpeechComplete" }));
      handlers.onClose(1000);
    });
    expect(
      await askClaude({
        session,
        request: speakRequest,
        openSocket
      })
    ).toEqual({
      kind: ClaudeAnswerKind.SPOKEN,
      packets: [new Uint8Array([1])],
      closeCode: 1000
    });
    expect(urls[0]?.protocol).toBe("wss:");
    expect(urls[0]?.searchParams.get("organization_uuid")).toBe("org-2");
  });

  it("asks again without naming a backend the service does not know", async () => {
    const { openSocket, urls } = socketThat(handlers => handlers.onClose(4421));
    await askClaude({
      session: claude().session,
      request: speakRequest,
      openSocket
    });
    expect(urls.map(url => url.searchParams.has("speech_backend"))).toEqual([true, false]);
  });

  it("says when a turned-down socket is a check for robots, and stays signed in", async () => {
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
      await askClaude({
        session,
        request: speakRequest,
        openSocket
      })
    ).toEqual({ kind: ClaudeAnswerKind.CHALLENGED });
    expect(await session.isSignedIn()).toBe(true);
  });

  it("drops a sign-in claude.ai no longer takes", async () => {
    const { session } = fakeSession({ answer: () => new Response("{}", { status: 403 }) });
    expect(
      await askClaude({
        session,
        request: speakRequest
      })
    ).toEqual({ kind: ClaudeAnswerKind.SIGNED_OUT });
    expect(await session.isSignedIn()).toBe(false);
  });
});
