// Reads a page's message that crossed the boundary as `unknown`; undefined for anything malformed or unknown.
import type { WebviewMessage } from "@/shared/src/protocol/messaging/messages.ts";
import type { WalkthroughProtocolMap } from "@/shared/src/protocol/messaging/protocol-map.ts";
import { trusted } from "@/shared/src/trust.ts";
import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

import { PAGE_SCHEMAS } from "./schemas.ts";

function isPageName(name: unknown): name is keyof WalkthroughProtocolMap {
  return typeof name === "string" && Object.hasOwn(PAGE_SCHEMAS, name);
}

export function parseWebviewMessage(data: unknown) {
  if (!isRecord(data)) {
    return undefined;
  }

  const { type } = data;
  if (!isPageName(type)) {
    return undefined;
  }

  const result = PAGE_SCHEMAS[type].safeParse(data);
  return result.success
    ? trusted<WebviewMessage>({
        type,
        ...result.data
      })
    : undefined;
}
