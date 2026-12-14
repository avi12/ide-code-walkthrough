// The members the client reads out of what an agent sends; anything else, or of another type, reads as absent.
import { z } from "zod";

import { lenientList, lenientObject, optionalNumberSchema } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { optionalTextSchema } from "@/shared/src/text.ts";
import { acpNotificationSchema } from "@/shared/src/walkthrough/contracts/acp.ts";

export const permissionParamsSchema = z.object({
  options: lenientList(
    z.object({
      kind: optionalTextSchema,
      optionId: optionalTextSchema
    })
  ),
  toolCall: lenientObject({ kind: optionalTextSchema })
});

/** The contract's update, and the title a tool call carries. */
const sessionUpdateSchema = acpNotificationSchema.shape.params
  .unwrap()
  .shape.update.unwrap()
  .extend({ title: optionalTextSchema });

export type SessionUpdate = z.infer<typeof sessionUpdateSchema>;

export const sessionUpdateParamsSchema = z.object({ update: sessionUpdateSchema.optional().catch(undefined) });

export const readFileParamsSchema = z.object({
  path: optionalTextSchema,
  line: optionalNumberSchema,
  limit: optionalNumberSchema
});
