import { z } from "zod";

import { voiceGenderSchema, voiceSchema } from "@/shared/src/narration/speech/types.ts";

/** What a company's speech service calls a voice; for one it does not know it quietly reads in one of its own choosing. */
export const serverVoiceIdSchema = z
  .string()
  .regex(/^[\w-]{1,64}$/)
  .brand<"ServerVoiceId">();
export type ServerVoiceId = z.infer<typeof serverVoiceIdSchema>;

/** A voice as the company's own list has it: with what to ask its speech service for. */
export const serverVoiceSchema = voiceSchema.extend({ serverId: serverVoiceIdSchema });
export type ServerVoice = z.infer<typeof serverVoiceSchema>;

/** A company's own list, read entry by entry: one of another shape is left out, and does not cost the others. */
export function listOf<Entry>(entrySchema: z.ZodType<Entry>) {
  return z
    .array(entrySchema.nullable().catch(null))
    .transform(entries => entries.flatMap(entry => (entry === null ? [] : [entry])));
}

/** The gender behind a company's word for it ("female"); undefined for a word that names none. */
export function genderOf(word: string) {
  return voiceGenderSchema.safeParse(word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).data;
}
