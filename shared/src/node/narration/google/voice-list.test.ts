import { describe, expect, it } from "vitest";

import { fakeSession } from "@/shared/src/testing/fake-session.ts";

import { listsFor, mergeLists, readGoogleVoices } from "./voice-list.ts";

/** One list as Gemini's page answers it. */
function answer(voices: readonly (readonly unknown[])[]) {
  return JSON.stringify([
    ["wrb.fr", "ehqUIc", JSON.stringify([voices]), null, null, null, "generic"],
    ["di", 42]
  ]);
}
function entry({ id, name, description = "" }: { id: string; name: string; description?: string }) {
  return [id, "en", name, description, ["Hi"], "male", "Bye", false, false];
}
const orbit = entry({
  id: "orbit",
  name: "Orbit",
  description: "Energetic · Deeper voice"
});
const glow = entry({
  id: "E5",
  name: "Glow"
});

describe("Google's own list", () => {
  it("asks for every voice, and in English for the accents too", () => {
    expect(listsFor("en")).toEqual([
      ["en", true],
      ["en-US", true]
    ]);
    expect(listsFor("he")).toEqual([["he", true]]);
  });

  it("lists each voice once, with all that Google says of it", () => {
    const british = entry({
      id: "orbit",
      name: "Orbit",
      description: "British Accent · Deeper voice"
    });
    expect(mergeLists([answer([orbit, glow]), answer([glow, british])])).toEqual([
      {
        serverId: "orbit",
        shortName: "google-Orbit",
        locale: "mul",
        gender: "Male",
        description: "Energetic · Deeper voice · British Accent"
      },
      {
        serverId: "E5",
        shortName: "google-Glow",
        locale: "mul",
        gender: "Male"
      }
    ]);
  });

  it("leaves out an entry of another shape, and takes no half of a list", () => {
    expect(mergeLists([answer([["id only"], orbit])])).toHaveLength(1);
    expect(mergeLists([answer([orbit]), ""])).toBeUndefined();
    expect(mergeLists([])).toBeUndefined();
  });

  it("is asked for with what Gemini's page says, and only when somebody is signed in", async () => {
    const signedIn = fakeSession({
      answer: ({ method }) =>
        new Response(method === "POST" ? `)]}'\n\n123\n${answer([glow])}\n` : '{"SNlM0e":"proof","cfb2h":"build"}')
    });
    expect(
      await readGoogleVoices({
        session: signedIn.session,
        locale: "he"
      })
    ).toHaveLength(1);
    expect(signedIn.asked[1]?.path).toContain("bl=build");
    expect(String(signedIn.asked[1]?.body)).toContain("at=proof");
    const signedOut = fakeSession({ answer: () => new Response("<html></html>") });
    expect(
      await readGoogleVoices({
        session: signedOut.session,
        locale: "he"
      })
    ).toBeUndefined();
  });
});
