import { z } from "zod";

import type { Devtools, DevtoolsCommand } from "./devtools.ts";

export const HEADLESS_ARGS = ["--headless=new", "--window-size=1000,800"] as const;
export const PROFILE_ARGS = ["--no-first-run", "--no-default-browser-check"] as const;

export const versionSchema = z.object({ userAgent: z.string() });
const targetSchema = z.object({ targetId: z.string() });
const sessionSchema = z.object({ sessionId: z.string() });
const evaluationSchema = z.object({ result: z.object({ value: z.unknown() }) });
/** A new page in the browser, listening to its network: how to run a command or a script on it. */
export async function openTab({
  devtools,
  url,
  isOpenlyHeadless = false
}: {
  devtools: Devtools;
  url: string;
  /** Whether the site is told that nobody sees this browser, as the browser itself says it. */
  isOpenlyHeadless?: boolean;
}) {
  const { userAgent } = versionSchema.parse(await devtools.send({ method: "Browser.getVersion" }));
  const { targetId } = targetSchema.parse(
    await devtools.send({
      method: "Target.createTarget",
      params: {
        url: "about:blank"
      }
    })
  );
  const { sessionId } = sessionSchema.parse(
    await devtools.send({
      method: "Target.attachToTarget",
      params: {
        targetId,
        flatten: true
      }
    })
  );
  function send(command: Omit<DevtoolsCommand, "sessionId">) {
    return devtools.send({
      ...command,
      sessionId
    });
  }
  async function evaluate(expression: string) {
    const reply = await send({
      method: "Runtime.evaluate",
      params: {
        expression,
        awaitPromise: true,
        returnByValue: true
      }
    });
    return evaluationSchema.safeParse(reply).data?.result.value;
  }

  await send({ method: "Network.enable" });
  await send({
    method: "Network.setUserAgentOverride",
    params: {
      userAgent: isOpenlyHeadless ? userAgent : userAgent.replace("HeadlessChrome", "Chrome")
    }
  });
  await send({
    method: "Page.navigate",
    params: {
      url
    }
  });
  return {
    send,
    evaluate,
    /** Closes this page, so a reused browser is not left holding one per read. */
    async close() {
      await devtools.send({
        method: "Target.closeTarget",
        params: {
          targetId
        }
      });
    }
  };
}
