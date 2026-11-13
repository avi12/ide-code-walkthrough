import { describe, expect, it } from "vitest";

import {
  isPluginOrigin,
  pairResponseSchema,
  parsePairUrl,
  PluginPath,
  pluginUrl,
  sessionStateSchema,
  viewSchema
} from "./plugin-api.ts";

const CODE = "A1b2C3d4E5f6G7h8I9j0_-";

describe("parsePairUrl", () => {
  it("reads the origin and the code of the plugin's pairing page", () => {
    expect(parsePairUrl(`http://127.0.0.1:51234${PluginPath.PAIR_PAGE}?code=${CODE}`)).toEqual({
      origin: "http://127.0.0.1:51234",
      code: CODE
    });
  });

  it("refuses any other host, scheme, path or a malformed code", () => {
    for (const href of [
      `http://localhost:51234${PluginPath.PAIR_PAGE}?code=${CODE}`,
      `https://127.0.0.1:51234${PluginPath.PAIR_PAGE}?code=${CODE}`,
      `http://127.0.0.1:51234/other?code=${CODE}`,
      `http://127.0.0.1:51234${PluginPath.PAIR_PAGE}?code=short`,
      `http://127.0.0.1:51234${PluginPath.PAIR_PAGE}?code=${CODE}%3Cscript%3E`,
      `http://127.0.0.1:51234${PluginPath.PAIR_PAGE}`,
      "not a url"
    ]) {
      expect(parsePairUrl(href)).toBeNull();
    }
  });
});

describe("isPluginOrigin", () => {
  it("takes only http on 127.0.0.1", () => {
    expect(isPluginOrigin("http://127.0.0.1:4000")).toBe(true);
    expect(isPluginOrigin("http://127.0.0.1:4000/path")).toBe(false);
    expect(isPluginOrigin("https://127.0.0.1:4000")).toBe(false);
    expect(isPluginOrigin("http://evil.example")).toBe(false);
  });
});

describe("pluginUrl", () => {
  it("joins the path and encodes the query", () => {
    expect(
      pluginUrl({
        endpoint: {
          origin: "http://127.0.0.1:4000"
        },
        path: PluginPath.SESSION,
        query: {
          run: "a b"
        }
      })
    ).toBe("http://127.0.0.1:4000/code-walkthrough/api/session?run=a+b");
  });
});

describe("the plugin's answers", () => {
  it("accepts what the plugin sends and refuses what it never does", () => {
    expect(
      pairResponseSchema.safeParse({
        token: "t",
        run: "r",
        title: "Code Walkthrough",
        brief: "Reply Ready."
      }).success
    ).toBe(true);
    expect(
      pairResponseSchema.safeParse({
        token: "",
        run: "r",
        title: "",
        brief: "b"
      }).success
    ).toBe(false);
    expect(
      sessionStateSchema.safeParse({
        isWanted: true,
        viewId: "v1",
        title: "t",
        announcement: {
          id: 2,
          event: "walkthrough"
        }
      }).success
    ).toBe(true);
    expect(
      sessionStateSchema.safeParse({
        isWanted: true,
        viewId: "v1",
        title: "t",
        announcement: {
          id: 2,
          event: "dance"
        }
      }).success
    ).toBe(false);
    expect(
      viewSchema.safeParse({
        viewId: "v",
        title: "t",
        blocks: [
          {
            kind: "heading",
            text: "h"
          },
          {
            kind: "paragraph",
            text: "p"
          }
        ]
      }).success
    ).toBe(true);
  });
});
