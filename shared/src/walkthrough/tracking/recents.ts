// The chat history: a chat's turns as JSON text (so it fits one string field), and the recents list rules.
import { z } from "zod";

import { agentIdSchema } from "@/shared/src/agent-contract.ts";
import { fail, ok } from "@/shared/src/brand.ts";
import type { Result } from "@/shared/src/brand.ts";
import { undefinable } from "@/shared/src/guard.ts";
import type {
  ChatId,
  ChatTurn,
  LineRange,
  Reliance,
  StepMessage,
  Walkthrough,
  WalkthroughStep
} from "@/shared/src/model.ts";
import { chatIdSchema, chatTurnSchema, Role, sessionIdSchema } from "@/shared/src/model.ts";
import { savedChatSchema } from "@/shared/src/walkthrough/contracts/saved-chat.ts";
import type {
  SavedMessage,
  SavedRange,
  SavedReliance,
  SavedStep,
  SavedTurn,
  SavedWalkthrough
} from "@/shared/src/walkthrough/contracts/saved-chat.ts";
import { lineRange, projectPath, reliedPath, turnId } from "@/shared/src/walkthrough/model/brands.ts";
import { SchemaResultKind, validateJson, violationSummary } from "@/shared/src/walkthrough/model/schemas.ts";

import { areaName, inferredAreaName } from "./area.ts";

/** A finished chat kept so it can be opened again: its turns, and the agent session to continue it with. */
export const recentChatSchema = z.object({
  id: chatIdSchema,
  title: z.string(),
  updatedAt: z.number(),
  agent: undefinable(agentIdSchema),
  sessionId: undefinable(sessionIdSchema),
  turns: z.array(chatTurnSchema).readonly()
});
export type RecentChat = Readonly<z.infer<typeof recentChatSchema>>;

/** What the recents list shows of a chat; reading it does not need the turns. */
export type RecentSummary = Pick<RecentChat, "id" | "title" | "updatedAt" | "agent">;

export const MAX_RECENT_CHATS = 30;
/** Kept long enough for a tooltip to show the whole question; a row shortens it to its width itself. */
const MAX_TITLE = 500;
const DEFAULT_TITLE = "Chat";

/** `chat` first, replacing its earlier version, the oldest dropped past `MAX_RECENT_CHATS`. */
export function upsertRecent<T>({ list, chat, idOf }: { list: readonly T[]; chat: T; idOf: (item: T) => ChatId }) {
  return [chat, ...list.filter(item => idOf(item) !== idOf(chat))].slice(0, MAX_RECENT_CHATS);
}

/** The first question's first non-blank line, cut when long. */
export function titleOf(turns: readonly ChatTurn[]) {
  const question = turns.find(turn => turn.role === Role.USER)?.text ?? "";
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

function relianceJson(reliance: Reliance) {
  return {
    path: reliance.path,
    hash: reliance.hash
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
    ...(step.area === undefined ? {} : { area: step.area }),
    ...(step.reliesOn === undefined ? {} : { reliesOn: step.reliesOn.map(relianceJson) }),
    ...(step.thread === undefined ? {} : { thread: step.thread })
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

function rangeOf({ start, end }: SavedRange) {
  return lineRange({
    start,
    end
  });
}

function relianceOf({ path, hash }: SavedReliance) {
  const relied = reliedPath(path);
  return (
    relied === undefined
      ? undefined
      : {
          path: relied,
          hash
        }
  ) satisfies Reliance | undefined;
}

function messageOf({ role, text }: SavedMessage) {
  const known = roleOf(role);
  return (
    known === undefined
      ? undefined
      : {
          role: known,
          text
        }
  ) satisfies StepMessage | undefined;
}

function decodeStep(saved: SavedStep) {
  const thread = saved.thread?.map(messageOf).filter(message => message !== undefined);
  const file = projectPath(saved.file);
  const lines = rangeOf(saved);
  const focus = (saved.focus ?? []).map(rangeOf);
  const reliesOn = saved.reliesOn?.map(relianceOf);
  const isReliesOnReadable = reliesOn?.every(item => item !== undefined) !== false;
  const definedRelies = (reliesOn ?? []).filter((item): item is Reliance => item !== undefined);
  const isReadable =
    isReliesOnReadable && file !== undefined && lines !== undefined && focus.every(range => range !== undefined);
  if (!isReadable) {
    return undefined;
  }

  const { title, explanation, mermaid, narration, area } = saved;
  return {
    file,
    lines,
    title,
    explanation,
    mermaid,
    narration,
    area: areaName(area) ?? inferredAreaName(file),
    focus: focus.filter((range): range is LineRange => range !== undefined),
    ...(reliesOn === undefined ? {} : { reliesOn: definedRelies }),
    ...(thread === undefined ? {} : { thread })
  } satisfies WalkthroughStep | undefined;
}

function decodeWalkthrough({ title, summary, steps }: SavedWalkthrough) {
  const decoded = steps.map(decodeStep);
  return (
    decoded.every(step => step !== undefined)
      ? {
          title,
          summary,
          steps: decoded.filter(step => step !== undefined)
        }
      : undefined
  ) satisfies Walkthrough | undefined;
}

/** Accepts the upper-case role names the Kotlin plugin writes. */
function roleOf(value: string | undefined) {
  const lower = value?.toLowerCase();
  const isRole = lower === Role.USER || lower === Role.AGENT;
  return (isRole ? lower : undefined) satisfies Role | undefined;
}

function decodeTurn(saved: SavedTurn) {
  const id = turnId(saved.id);
  const role = roleOf(saved.role);
  const walkthrough = saved.walkthrough === undefined ? undefined : decodeWalkthrough(saved.walkthrough);
  const isWalkthroughReadable = saved.walkthrough === undefined || walkthrough !== undefined;
  if (id === undefined || role === undefined || !isWalkthroughReadable) {
    return undefined;
  }

  return {
    id,
    role,
    text: saved.text,
    walkthrough
  } satisfies ChatTurn | undefined;
}

/** An error naming why the text is not a saved chat: it is not JSON, breaks the saved-chat schema, or holds a value the model refuses. */
export function decodeChat(json: string) {
  const result = validateJson({
    name: "recent-chat",
    json
  });
  if (result.kind === SchemaResultKind.INVALID) {
    return fail(violationSummary({ errors: result.errors }));
  }

  const turns = savedChatSchema.parse(JSON.parse(json)).map(decodeTurn);
  const isReadable = turns.every(turn => turn !== undefined);
  return (
    isReadable ? ok(turns.filter(turn => turn !== undefined)) : fail("unreadable value in a saved turn")
  ) satisfies Result<readonly ChatTurn[]>;
}
