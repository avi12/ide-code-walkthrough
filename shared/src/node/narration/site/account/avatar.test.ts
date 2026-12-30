import { afterEach, describe, expect, it, vi } from "vitest";

import { initialsAvatar, pictureAvatar } from "./avatar.ts";
import { siteAccountSchema } from "./site-account.ts";

const PNG = Buffer.from("\u0089PNG picture", "latin1");
const PICTURE = "https://pictures.example/ada.png";

function answering(response: Response) {
  const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(response));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function withPicture(picture = PICTURE) {
  return siteAccountSchema.parse({
    email: "ada@example.com",
    picture
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("an account's round picture", () => {
  it.each([
    [{ name: "Ada Augusta Vale" }, "AV"],
    [{ name: "ada" }, "A"],
    [{ email: "ada@example.com" }, "A"],
    [{ name: "עדה כהן" }, "עכ"],
    [{ name: "<&>" }, ""]
  ])("shows the initials of %o", (account, initials) => {
    expect(initialsAvatar(siteAccountSchema.parse(account))).toContain(`>${initials}</text>`);
  });

  it("is the account's own once it is loaded, without anything of the sign-in, and only once", async () => {
    const fetch = answering(new Response(PNG));
    const account = withPicture();
    expect(await pictureAvatar(account)).toContain(`data:image/png;base64,${PNG.toString("base64")}`);
    await pictureAvatar(account);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toBe(PICTURE);
    expect(fetch.mock.calls[0]?.[1]).not.toHaveProperty("headers");
  });

  it("is none when the server has no picture either editor draws", async () => {
    answering(new Response("<svg onload='alert(1)'/>"));
    expect(await pictureAvatar(withPicture())).toBeUndefined();
    answering(new Response(PNG, { status: 404 }));
    expect(await pictureAvatar(withPicture())).toBeUndefined();
  });

  it("is never asked for at an address that is not https", async () => {
    const fetch = answering(new Response(PNG));
    expect(await pictureAvatar(withPicture("http://pictures.example/ada.png"))).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });
});
