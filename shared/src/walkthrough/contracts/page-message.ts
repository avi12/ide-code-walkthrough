// A message a page of the JetBrains plugin posts to the IDE; which fields it needs depends on its `type`.
import { z } from "zod";

import { integerSchema } from "./json.ts";

const typedSchema = z.looseObject({});
const textMessageSchema = typedSchema.extend({
  text: z.string()
});
const turnMessageSchema = typedSchema.extend({
  turn: integerSchema
});

export const pageMessageSchema = z.union([
  typedSchema.extend({
    type: z.enum(["clearRecents", "toggleEditor", "next", "previous", "cancel", "reset", "mic", "narrate"])
  }),
  textMessageSchema.extend({
    type: z.enum(["ask", "stepReply"])
  }),
  textMessageSchema.extend({
    type: z.literal("tooltip"),
    x: z.number().optional(),
    y: z.number().optional(),
    w: z.number().optional(),
    h: z.number().optional()
  }),
  typedSchema.extend({
    type: z.enum(["openRecent", "deleteRecent"]),
    id: z.string()
  }),
  turnMessageSchema.extend({
    type: z.literal("goTo"),
    stepIndex: integerSchema.min(0)
  }),
  turnMessageSchema.extend({
    type: z.literal("reloadFrom"),
    step: integerSchema.min(0)
  }),
  turnMessageSchema.extend({
    type: z.literal("narrateAnswer")
  }),
  typedSchema.extend({
    type: z.literal("setTarget"),
    target: z.string()
  }),
  typedSchema.extend({
    type: z.literal("setModel"),
    agent: z.string(),
    model: z.string()
  }),
  typedSchema.extend({
    type: z.literal("setEffort"),
    effort: z.string()
  }),
  typedSchema.extend({
    type: z.literal("cursor"),
    cursor: z.string()
  }),
  typedSchema.extend({
    type: z.literal("narrationFocus"),
    sentence: integerSchema
  }),
  typedSchema.extend({
    type: z.literal("openLink"),
    url: z.string()
  }),
  typedSchema.extend({
    type: z.literal("height"),
    px: integerSchema
  })
]);
