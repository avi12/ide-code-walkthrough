import { describe, expect, it, vi } from "vitest";

import { translate } from "@/shared/src/i18n/index.ts";
import { fakeSession } from "@/shared/src/testing/fake-session.ts";

import { fetchGeminiPage, readGoogleAccount } from "./gemini-page.ts";

const PICTURE = "https://lh3.googleusercontent.com/ogw/ada=s83-c-mo";

/** The part of Gemini's page that its toolbar is made of. */
function page({ name, picture }: { name: string; picture: string }) {
  const toolbar = [
    1,
    0,
    0,
    null,
    "0",
    name && "ada@example.com",
    "",
    "",
    1,
    name,
    picture,
    name && `Signed in as ${name}`
  ];
  return new Response(`<img src="${PICTURE}"><script>gbar={CONFIG:[[${JSON.stringify(toolbar)}]]}</script>`);
}

function robotCheck() {
  return new Response(null, {
    status: 302,
    headers: {
      location: "https://www.google.com/sorry/index?continue=https://gemini.google.com/app"
    }
  });
}

describe("a check for robots", () => {
  it("is told as one, and not asked again", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(robotCheck()));
    await expect(fetchGeminiPage({ fetch })).rejects.toThrow(translate("voices_robot_check"));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("is told to whoever is signed in too", async () => {
    const { session } = fakeSession({ answer: robotCheck });
    await expect(readGoogleAccount(session)).rejects.toThrow(translate("voices_robot_check"));
  });
});

describe("whose Google account it is", () => {
  it.each(["Ada Vale", 'Ada "Countess" Vale', "עדה כהן"])("is read from Gemini's page: %s", async name => {
    const { session, asked } = fakeSession({
      answer: () =>
        page({
          name,
          picture: PICTURE
        })
    });
    expect(await readGoogleAccount(session)).toEqual({
      name,
      picture: PICTURE
    });
    expect(asked).toEqual([{ path: "/app" }]);
  });

  it("is nobody's on a page for anybody", async () => {
    const { session } = fakeSession({
      answer: () =>
        page({
          name: "",
          picture: "https://lh3.googleusercontent.com/ogw/default-user=s83"
        })
    });
    expect(await readGoogleAccount(session)).toBeUndefined();
  });
});
