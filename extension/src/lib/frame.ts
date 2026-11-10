import { z } from "./zod.ts";

/** A picture handed to the page: base64 bytes, their type and size. */
export const frameSchema = z.object({
  base64: z.string(),
  mimeType: z.string(),
  width: z.number(),
  height: z.number()
});
export type Frame = z.infer<typeof frameSchema>;
