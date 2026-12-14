import type { HostMessage, WebviewMessage } from "@/shared/src/protocol/messaging/messages.ts";
import type { HostProtocolMap, WalkthroughProtocolMap } from "@/shared/src/protocol/messaging/protocol-map.ts";
import { FLAT_HOST_MESSAGES } from "@/shared/src/protocol/messaging/protocol-map.ts";
// Reads a message that crossed the boundary as `unknown`; undefined for anything malformed or unknown. The wire is
// flat (`{ type, ...fields }`), except for the host messages that carry a view as `{ type, data }`.
import { trusted } from "@/shared/src/trust.ts";
import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

import { HOST_SCHEMAS, PAGE_SCHEMAS } from "./schemas.ts";

const FLAT: ReadonlySet<string> = new Set(FLAT_HOST_MESSAGES);

function isPageName(name: unknown): name is keyof WalkthroughProtocolMap {
  return typeof name === "string" && Object.hasOwn(PAGE_SCHEMAS, name);
}

function isHostName(name: unknown): name is keyof HostProtocolMap {
  return typeof name === "string" && Object.hasOwn(HOST_SCHEMAS, name);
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

export function parseHostMessage(data: unknown) {
  if (!isRecord(data)) {
    return undefined;
  }

  const { type } = data;
  if (!isHostName(type)) {
    return undefined;
  }

  const isFlat = FLAT.has(type);
  const result = HOST_SCHEMAS[type].safeParse(isFlat ? data : data["data"]);
  if (!result.success) {
    return undefined;
  }

  return trusted<HostMessage>(
    isFlat
      ? {
          type,
          ...(isRecord(result.data) ? result.data : {})
        }
      : {
          type,
          data: result.data
        }
  );
}
