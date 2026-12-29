import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { forgetVisits, hasAddress, hasVisited } from "./visits.ts";

const HOME = "https://gemini.google.com/app";

describe("the pages a sign-in window has been on", () => {
  let profile = "";
  beforeEach(async () => {
    profile = await mkdtemp(path.join(tmpdir(), "visits-"));
    await mkdir(path.join(profile, "Default"));
  });
  afterEach(() =>
    rm(profile, {
      recursive: true,
      force: true
    })
  );

  it("finds an address at the start of a record, with its title right after it", () => {
    const history = Buffer.from(`\u0001\u0008${HOME}Gemini`);
    expect(
      hasAddress({
        history,
        url: HOME
      })
    ).toBe(true);
  });

  it("does not take an address inside another one for a visit", () => {
    const history = Buffer.from(`\u0008https://accounts.google.com/ServiceLogin?continue=${HOME}`);
    expect(
      hasAddress({
        history,
        url: HOME
      })
    ).toBe(false);
  });

  it("has visited nothing before the history is written and after it is forgotten", async () => {
    const visit = {
      profile,
      url: HOME
    };
    expect(await hasVisited(visit)).toBe(false);
    await writeFile(path.join(profile, "Default", "History"), `\u0008${HOME}`);
    expect(await hasVisited(visit)).toBe(true);
    await forgetVisits(profile);
    expect(await hasVisited(visit)).toBe(false);
  });
});
