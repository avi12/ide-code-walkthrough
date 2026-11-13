// The chat history: a chat's turns as JSON text (so it fits one string field), and the recents list rules.
import type { AgentId } from "@/shared/src/agent-contract.ts";
import { fail, ok } from "@/shared/src/brand.ts";
import type { Result } from "@/shared/src/brand.ts";
import type { ChatId, ChatTurn, LineRange, Role, SessionId, Walkthrough, WalkthroughStep } from "@/shared/src/model.ts";

import { areaName, inferredAreaName } from "./area.ts";
import { lineRange, projectPath, turnId } from "./brands.ts";
import { isRecord } from "./fenced-blocks.ts";
import type { JsonObject } from "./fenced-blocks.ts";
import { validateJson, violationSummary } from "./schemas.ts";

/** A finished chat kept so it can be opened again: its turns, and the agent session to continue it with. */
export interface RecentChat {
  readonly id: ChatId;
  readonly title: string;
  readonly updatedAt: number;
  readonly agent: AgentId | undefined;
  readonly sessionId: SessionId | undefined;
  readonly turns: readonly ChatTurn[];
}

/** What the recents list shows of a chat; reading it does not need the turns. */
export type RecentSummary = Pick<RecentChat, "id" | "title" | "updatedAt" | "agent">;

export const MAX_RECENT_CHATS = 30;
const MAX_TITLE = 80;
const DEFAULT_TITLE = "Chat";

/** `chat` first, replacing its earlier version, the oldest dropped past `MAX_RECENT_CHATS`. */
export function upsertRecent<T>({ list, chat, idOf }: { list: readonly T[]; chat: T; idOf: (item: T) => ChatId }) {
  return [chat, ...list.filter(item => idOf(item) !== idOf(chat))].slice(0, MAX_RECENT_CHATS);
}

/** The first question's first non-blank line, cut when long. */
export function titleOf(turns: readonly ChatTurn[]) {
  const question = turns.find(turn => turn.role === "user")?.text ?? "";
  const line =
    question
      .split(/\r\n|\n|\r/)
      .find(candidate => candidate.trim() !== "")
      ?.trim() ?? "";
  if (line.length > MAX_TITLE) {
    return `${line.slice(0, MAX_TITLE).trimEnd()}…`;
  }

  return line === "" ? DEFAULT_TITLE : line;
}

function rangeJson(range: LineRange) {
  return {
    start: range.start,
    end: range.end
  };
}

function stepJson(step: WalkthroughStep) {
  return {
    file: step.file,
    start: step.lines.start,
    end: step.lines.end,
    title: step.title,
    explanation: step.explanation,
    ...(step.mermaid === undefined ? {} : { mermaid: step.mermaid }),
    narration: step.narration,
    focus: step.focus.map(rangeJson),
    ...(step.area === undefined ? {} : { area: step.area })
  };
}

function walkthroughJson(walkthrough: Walkthrough) {
  return {
    title: walkthrough.title,
    summary: walkthrough.summary,
    steps: walkthrough.steps.map(stepJson)
  };
}

function turnJson(turn: ChatTurn) {
  return {
    id: turn.id,
    role: turn.role,
    text: turn.text,
    ...(turn.walkthrough === undefined ? {} : { walkthrough: walkthroughJson(turn.walkthrough) })
  };
}

export function encodeChat(turns: readonly ChatTurn[]) {
  return JSON.stringify(turns.map(turnJson));
}

function stringOf({ json, key }: { json: JsonObject; key: string }) {
  const value = json[key];
  return typeof value === "string" ? value : undefined;
}

function objectsOf({ json, key }: { json: JsonObject; key: string }) {
  const value = json[key];
  const items: readonly unknown[] | undefined = Array.isArray(value) ? value : undefined;
  return (items?.every(isRecord) === true ? (items as readonly JsonObject[]) : undefined) satisfies
    | readonly JsonObject[]
    | undefined;
}

function rangeOf(json: JsonObject) {
  const { start, end } = json;
  return (
    typeof start === "number" && typeof end === "number"
      ? lineRange({
          start,
          end
        })
      : undefined
  ) satisfies LineRange | undefined;
}

function decodeStep(json: JsonObject) {
  const file = projectPath(
    stringOf({
      json,
      key: "file"
    }) ?? ""
  );
  const lines = rangeOf(json);
  const focus = (
    objectsOf({
      json,
      key: "focus"
    }) ?? []
  ).map(rangeOf);
  const title = stringOf({
    json,
    key: "title"
  });
  const explanation = stringOf({
    json,
    key: "explanation"
  });
  const narration = stringOf({
    json,
    key: "narration"
  });
  const isReadable =
    file !== undefined &&
    lines !== undefined &&
    title !== undefined &&
    explanation !== undefined &&
    narration !== undefined &&
    focus.every(range => range !== undefined);
  if (!isReadable) {
    return undefined;
  }

  return {
    file,
    lines,
    title,
    explanation,
    mermaid: stringOf({
      json,
      key: "mermaid"
    }),
    narration,
    area:
      areaName(
        stringOf({
          json,
          key: "area"
        })
      ) ?? inferredAreaName(file),
    focus: focus.filter((range): range is LineRange => range !== undefined)
  } satisfies WalkthroughStep | undefined;
}

function decodeWalkthrough(json: JsonObject) {
  const title = stringOf({
    json,
    key: "title"
  });
  const summary = stringOf({
    json,
    key: "summary"
  });
  const steps = (
    objectsOf({
      json,
      key: "steps"
    }) ?? []
  ).map(decodeStep);
  const isReadable = title !== undefined && summary !== undefined && steps.every(step => step !== undefined);
  return (
    isReadable
      ? {
          title,
          summary,
          steps: steps.filter(step => step !== undefined)
        }
      : undefined
  ) satisfies Walkthrough | undefined;
}

/** Accepts the upper-case role names the Kotlin plugin writes. */
function roleOf(value: string | undefined) {
  const lower = value?.toLowerCase();
  return (lower === "user" || lower === "agent" ? lower : undefined) satisfies Role | undefined;
}

function decodeTurn(json: JsonObject) {
  const id = typeof json["id"] === "number" ? turnId(json["id"]) : undefined;
  const role = roleOf(
    stringOf({
      json,
      key: "role"
    })
  );
  const text = stringOf({
    json,
    key: "text"
  });
  const rawWalkthrough = json["walkthrough"];
  const walkthrough = isRecord(rawWalkthrough) ? decodeWalkthrough(rawWalkthrough) : undefined;
  const isWalkthroughReadable = rawWalkthrough === undefined || walkthrough !== undefined;
  if (id === undefined || role === undefined || text === undefined || !isWalkthroughReadable) {
    return undefined;
  }

  return {
    id,
    role,
    text,
    walkthrough
  } satisfies ChatTurn | undefined;
}

/** An error naming why the text is not a saved chat: it is not JSON, breaks the saved-chat schema, or holds a value the model refuses. */
export function decodeChat(json: string) {
  const result = validateJson({
    name: "recent-chat",
    json
  });
  if (result.kind === "invalid") {
    return fail(violationSummary({ errors: result.errors }));
  }

  const items: unknown = JSON.parse(json);
  const records: readonly unknown[] = Array.isArray(items) ? items : [];
  const turns = records.map(item => (isRecord(item) ? decodeTurn(item) : undefined));
  const isReadable = turns.every(turn => turn !== undefined);
  return (
    isReadable ? ok(turns.filter(turn => turn !== undefined)) : fail("unreadable value in a saved turn")
  ) satisfies Result<readonly ChatTurn[]>;
}
