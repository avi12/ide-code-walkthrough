// The stdio protocol between the Visual Studio extension and its host (`visualstudio/PROTOCOL.md`).
import { z } from "zod";

import type { Brand } from "@/shared/src/brand.ts";
import { brand } from "@/shared/src/brand.ts";
import { jsonObjectSchema } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

/** A request's id: a positive integer, counted per sender. */
export type RequestId = Brand<number, "RequestId">;

const requestIdSchema = z
  .int()
  .positive()
  .transform(id => brand<RequestId>(id));
const paramsSchema = jsonObjectSchema.default({});

/** One line: a request, a notification, or the error or result that answers a request. */
export const rpcLineSchema = z.union([
  z
    .object({
      id: requestIdSchema,
      method: z.string(),
      params: paramsSchema
    })
    .transform(fields => ({
      kind: "request" as const,
      ...fields
    })),
  z
    .object({
      id: z.undefined().optional(),
      method: z.string(),
      params: paramsSchema
    })
    .transform(({ method, params }) => ({
      kind: "notification" as const,
      method,
      params
    })),
  z
    .object({
      id: requestIdSchema,
      error: z.string()
    })
    .transform(fields => ({
      kind: "error" as const,
      ...fields
    })),
  z
    .looseObject({ id: requestIdSchema })
    .refine(fields => "result" in fields)
    .transform(({ id, result }) => ({
      kind: "result" as const,
      id,
      result
    }))
]);
export type RpcLine = z.infer<typeof rpcLineSchema>;

export const pageSchema = z.enum(["chat", "step"]);
export type Page = z.infer<typeof pageSchema>;

/** The solution's folder as the host keeps it: absolute with forward slashes; null when nothing is open. */
export const rootSchema = z
  .string()
  .refine(root => root.trim() !== "")
  .transform(root => root.replaceAll("\\", "/").replace(/(?<!:)\/+$/, ""))
  .nullable();

const lineSchema = z.int().nonnegative();

/** What is selected in the editor; null when nothing is. */
export const selectionSchema = z
  .object({
    file: z.string().transform(file => file.replaceAll("\\", "/")),
    startLine: lineSchema,
    endLine: lineSchema,
    isEndAtLineStart: z.boolean()
  })
  .refine(({ startLine, endLine }) => endLine >= startLine)
  .nullable();
export type Selection = Readonly<NonNullable<z.infer<typeof selectionSchema>>>;
