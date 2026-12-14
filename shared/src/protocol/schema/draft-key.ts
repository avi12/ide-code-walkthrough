// Which unsent reply belongs to the step on screen: the step as written about particular code.
import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
import type { ChatId, Reliance } from "@/shared/src/model.ts";

import type { StepKey } from "./ids.ts";

/** A step's place in one chat; turn numbers start over in each chat. */
const draftStepSchema = z.string().min(1).brand<"DraftStep">();
type DraftStep = z.infer<typeof draftStepSchema>;
const codeFingerprintSchema = z.string().min(1).brand<"CodeFingerprint">();
type CodeFingerprint = z.infer<typeof codeFingerprintSchema>;

export const draftKeySchema = z.object({
  step: draftStepSchema,
  /** The code the step was written about; null until what it relies on has been worked out. */
  code: codeFingerprintSchema.nullable()
});
export type DraftKey = Readonly<z.infer<typeof draftKeySchema>>;

const FNV_OFFSET_BASIS = 0x81_1c_9d_c5;
const FNV_PRIME = 0x01_00_01_93;
const HEX_RADIX = 16;

/** 32-bit FNV-1a, to keep the saved key short however many files a step relies on. */
function fingerprintOf(reliesOn: readonly Reliance[]) {
  const text = reliesOn
    .map(({ path, hash }) => `${path}=${hash}`)
    .toSorted()
    .join("\n");
  let digest = FNV_OFFSET_BASIS;
  for (let index = 0; index < text.length; index++) {
    digest = Math.imul(digest ^ text.charCodeAt(index), FNV_PRIME);
  }
  return brand<CodeFingerprint>(`${reliesOn.length}:${(digest >>> 0).toString(HEX_RADIX)}`);
}

export function draftKeyOf({
  chatId,
  key,
  reliesOn
}: {
  chatId: ChatId | undefined;
  key: StepKey;
  reliesOn: readonly Reliance[] | undefined;
}) {
  return {
    step: brand<DraftStep>(`${chatId ?? ""}/${key}`),
    code: reliesOn === undefined ? null : fingerprintOf(reliesOn)
  } satisfies DraftKey;
}
