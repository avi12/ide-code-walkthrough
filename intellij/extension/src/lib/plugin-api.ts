import { z } from "./zod.ts";

/*
 * The plugin's localhost endpoint, as the extension speaks to it. The Kotlin half lives in the
 * plugin's `voice/glic/BridgeProtocol.kt`; the paths, field names and values here must match it.
 */

export const PLUGIN_HOST = "127.0.0.1";
const PREFIX = "/code-walkthrough";

export const PluginPath = {
  PAIR_PAGE: `${PREFIX}/pair`,
  PAIR: `${PREFIX}/api/pair`,
  SESSION: `${PREFIX}/api/session`,
  VIEW: `${PREFIX}/api/view`,
  FRAME: `${PREFIX}/api/frame`,
  CLIP: `${PREFIX}/api/clip`,
  REPORT: `${PREFIX}/api/report`
} as const;

/** The query parameter of the pairing page that carries the one-time code. */
export const PAIR_CODE_PARAMETER = "code";

/** Set on the pairing page's `<html>` once the extension runs there, so the page hides its install steps. */
export const INSTALLED_ATTRIBUTE = "data-code-walkthrough-extension";

/** The picture's size rides in these headers, so the worker needs no decoder. */
export const ImageHeader = {
  WIDTH: "x-image-width",
  HEIGHT: "x-image-height"
} as const;

/** What a spoken nudge is about: the walkthrough that arrived, or an answer without one. */
export const ClipEvent = {
  WALKTHROUGH: "walkthrough",
  ANSWER: "answer"
} as const;
export type ClipEvent = (typeof ClipEvent)[keyof typeof ClipEvent];

/** The session as the worker reports it to the plugin. */
export const LiveState = {
  OPENING: "opening",
  BRIEFING: "briefing",
  LIVE: "live",
  PAUSED: "paused",
  RECONNECTING: "reconnecting",
  FAILED: "failed"
} as const;
export type LiveState = (typeof LiveState)[keyof typeof LiveState];

export const BlockKind = {
  HEADING: "heading",
  PARAGRAPH: "paragraph"
} as const;
export type BlockKind = (typeof BlockKind)[keyof typeof BlockKind];

export const pairResponseSchema = z.object({
  token: z.string().min(1),
  run: z.string().min(1),
  title: z.string(),
  brief: z.string().min(1)
});
export type PairResponse = z.infer<typeof pairResponseSchema>;

const announcementSchema = z.object({
  id: z.number().int(),
  event: z.enum(ClipEvent)
});
export type Announcement = z.infer<typeof announcementSchema>;

export const sessionStateSchema = z.object({
  isWanted: z.boolean(),
  viewId: z.string(),
  title: z.string(),
  announcement: announcementSchema.nullable()
});
export type SessionState = z.infer<typeof sessionStateSchema>;

const blockSchema = z.object({
  kind: z.enum(BlockKind),
  text: z.string()
});
export type Block = z.infer<typeof blockSchema>;

export const viewSchema = z.object({
  viewId: z.string(),
  title: z.string(),
  blocks: z.array(blockSchema)
});
export type View = z.infer<typeof viewSchema>;

export const ReportKind = {
  STATE: "state",
  CAPTION: "caption",
  CLOSED: "closed"
} as const;

export type Report =
  | {
      kind: typeof ReportKind.STATE;
      state: LiveState;
      detail: string;
    }
  | {
      kind: typeof ReportKind.CAPTION;
      line: string;
      speaker: string;
      text: string;
      isFinal: boolean;
    }
  | { kind: typeof ReportKind.CLOSED };

/** Where the plugin listens and the token it hands out at pairing. */
export interface Endpoint {
  origin: string;
  token: string;
}

const CODE_PATTERN = /^[\w-]{16,128}$/;

/** The plugin's origin and the one-time code from a pairing page's address, or null for any other page. */
export function parsePairUrl(href: string) {
  const url = URL.canParse(href) ? new URL(href) : null;
  const isPairPage = url?.protocol === "http:" && url.hostname === PLUGIN_HOST && url.pathname === PluginPath.PAIR_PAGE;
  if (!url || !isPairPage) {
    return null;
  }

  const code = url.searchParams.get(PAIR_CODE_PARAMETER) ?? "";
  if (!CODE_PATTERN.test(code)) {
    return null;
  }

  return {
    origin: url.origin,
    code
  };
}

/** Only the plugin on this machine: http on 127.0.0.1, any port. */
export function isPluginOrigin(origin: string) {
  const url = URL.canParse(origin) ? new URL(origin) : null;
  return url?.protocol === "http:" && url.hostname === PLUGIN_HOST && url.origin === origin;
}

export function pluginUrl({
  endpoint,
  path,
  query = {}
}: {
  endpoint: { origin: string };
  path: string;
  query?: Record<string, string>;
}) {
  const url = new URL(path, endpoint.origin);
  for (const [name, value] of Object.entries(query)) {
    url.searchParams.set(name, value);
  }
  return url.href;
}
