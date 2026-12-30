import { describe, expect, it } from "vitest";

import { browserFolder, everyBrowserFolder, findBrowser } from "./browser.ts";

const HOME = "/home/a";

const INSTALLS = [
  {
    platform: "win32",
    environment: {
      ProgramFiles: "C:\\Program Files"
    },
    browser: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
  },
  {
    platform: "darwin",
    environment: {},
    browser: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  },
  {
    platform: "linux",
    environment: {
      PATH: "/opt/bin"
    },
    browser: "/opt/bin/google-chrome"
  }
] as const;

describe("the browser a sign-in is made in", () => {
  it.each(INSTALLS)("is found on $platform", ({ platform, environment, browser }) => {
    expect(
      findBrowser({
        platform,
        environment,
        home: HOME,
        exists: file => file === browser
      })
    ).toBe(browser);
  });

  it("keeps a snap's profile where the snap may go", () => {
    const snap = "/home/a/snap/chromium/common/ide-code-walkthrough";
    expect(
      browserFolder({
        browser: "/snap/bin/chromium",
        home: HOME
      })
    ).toBe(snap);
    expect(everyBrowserFolder(HOME)).toContain(snap);
    expect(
      browserFolder({
        browser: "/usr/bin/google-chrome",
        home: HOME
      })
    ).toMatch(/\.ide-code-walkthrough$/);
  });
});
