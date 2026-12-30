import { describe, expect, it } from "vitest";

import { browserFolder, everyBrowserFolder, findCopilotBrowser } from "@/shared/src/node/browser/browser.ts";
import type { BrowserLaunch, Devtools, DevtoolsEvent } from "@/shared/src/node/browser/devtools.ts";
import { RECORD_END } from "@/shared/src/node/copilot/hub/hub-protocol.ts";
import type { SharedTurns } from "@/shared/src/node/turns/shared-turns.ts";

import { createPageChat, NEEDS_BROWSER, NEEDS_SIGN_IN } from "./page-chat.ts";
import { PageState, PRESS_SEND } from "./page-script.ts";

const { signal } = new AbortController();
const inTurn = (({ run }) => run()) satisfies SharedTurns;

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
    browser: "/opt/bin/chromium"
  }
];

const HUB_EVENTS: readonly DevtoolsEvent[] = [
  {
    method: "Network.webSocketCreated",
    params: {
      requestId: "1",
      url: "wss://substrate.office.com/m365Copilot/Chathub/?x=1"
    }
  },
  {
    method: "Network.webSocketFrameReceived",
    params: {
      requestId: "1",
      response: {
        payloadData:
          JSON.stringify({
            type: 2,
            item: {
              result: {
                value: "Success"
              },
              messages: [
                {
                  author: "bot",
                  text: "hello"
                }
              ]
            }
          }) + RECORD_END
      }
    }
  }
];

/** A page that goes through `states`, then answers on the hub socket once Send is pressed. */
function fakePage(states: readonly string[]) {
  const typed: unknown[] = [];
  const launches: BrowserLaunch[] = [];
  let listener: ((event: DevtoolsEvent) => void) | undefined;
  let step = 0;
  const devtools: Devtools = {
    send({ method, params }) {
      if (method === "Input.insertText") {
        typed.push(params?.["text"]);
      }

      let value: string | undefined;
      if (params?.["expression"] === PRESS_SEND) {
        for (const event of HUB_EVENTS) {
          listener?.(event);
        }
      } else if (method === "Runtime.evaluate") {
        value = states[Math.min(step, states.length - 1)];
        step += 1;
      }

      return Promise.resolve({
        userAgent: "HeadlessChrome",
        targetId: "t",
        sessionId: "s",
        result: {
          value
        }
      });
    },
    onEvent(added) {
      listener = added;
    },
    close: () => Promise.resolve()
  };
  return {
    typed,
    launches,
    launch(launch: BrowserLaunch) {
      launches.push(launch);
      return devtools;
    }
  };
}

describe("the Copilot page", () => {
  for (const { platform, environment, browser } of INSTALLS) {
    it(`finds a browser and asks on ${platform}`, async () => {
      function exists(file: string) {
        return file === browser;
      }
      expect(
        findCopilotBrowser({
          platform,
          environment,
          home: "/home/a",
          exists
        })
      ).toBe(browser);

      const page = fakePage([PageState.LOADING, PageState.EMPTY, PageState.READY]);
      const ask = createPageChat({
        inTurn,
        platform,
        environment,
        home: "/home/a",
        exists,
        launch: page.launch,
        stepMs: 0
      });
      expect(
        await ask({
          prompt: "a\nb",
          signal
        })
      ).toMatchObject({
        kind: "answered",
        text: "hello"
      });
      expect(page.typed).toEqual(["a b"]);
      expect(page.launches[0]?.browser).toBe(browser);
    });
  }

  it("keeps a snap's profile where the snap may go", () => {
    const home = "/home/a";
    const snap = "/home/a/snap/chromium/common/ide-code-walkthrough";
    expect(
      browserFolder({
        browser: "/snap/bin/chromium",
        home
      })
    ).toBe(snap);
    expect(everyBrowserFolder(home)).toContain(snap);
    expect(
      browserFolder({
        browser: "/usr/bin/google-chrome",
        home
      })
    ).toMatch(/\.ide-code-walkthrough$/);
  });

  it("says what to install when there is no browser", async () => {
    const ask = createPageChat({
      inTurn,
      platform: "linux",
      environment: {},
      exists: () => false
    });
    expect(
      await ask({
        prompt: "hi",
        signal
      })
    ).toEqual({
      kind: "failed",
      reason: NEEDS_BROWSER
    });
  });

  it("opens a window to sign in when the page stays signed out", async () => {
    const opened: BrowserLaunch[] = [];
    const ask = createPageChat({
      inTurn,
      platform: "linux",
      environment: {},
      exists: () => true,
      launch: fakePage([PageState.SIGNED_OUT]).launch,
      openWindow: launch => opened.push(launch),
      stepMs: 0
    });
    expect(
      await ask({
        prompt: "hi",
        signal
      })
    ).toEqual({
      kind: "failed",
      reason: NEEDS_SIGN_IN
    });
    expect(opened).toHaveLength(1);
    expect(opened[0]?.args).not.toContain("--headless=new");
  });
});
