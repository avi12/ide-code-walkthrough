import { zod } from "./zod.ts";

/** A picture handed to the page: base64 bytes, their type and size. */
export const frameSchema = zod.object({
  base64: zod.string(),
  mimeType: zod.string(),
  width: zod.number(),
  height: zod.number()
});
export type Frame = zod.infer<typeof frameSchema>;
