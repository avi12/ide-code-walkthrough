import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { z } from "zod";

const CIPHER = "aes-256-gcm";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

/** The key as a keyring holds it, in text: just as many bytes as the cipher takes. */
export const userKeySchema = z
  .string()
  .trim()
  .pipe(z.base64())
  .transform(text => Buffer.from(text, "base64"))
  .refine(key => key.length === KEY_BYTES)
  .brand<"UserKey">();
export type UserKey = z.infer<typeof userKeySchema>;

/** A key nobody had before, as a keyring takes it. */
export function newUserKeyText() {
  return randomBytes(KEY_BYTES).toString("base64");
}

/** Seals `text` with `key`, so that nobody without it can read or change it. */
export function sealWithKey({ key, text }: { key: UserKey; text: string }) {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(CIPHER, key, nonce, { authTagLength: TAG_BYTES });
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64");
}

/** The text that was sealed; fails for another key, or when it was changed. */
export function openWithKey({ key, sealed }: { key: UserKey; sealed: string }) {
  const bytes = Buffer.from(sealed, "base64");
  const bodyStart = NONCE_BYTES + TAG_BYTES;
  const decipher = createDecipheriv(CIPHER, key, bytes.subarray(0, NONCE_BYTES), { authTagLength: TAG_BYTES });
  decipher.setAuthTag(bytes.subarray(NONCE_BYTES, bodyStart));
  return Buffer.concat([decipher.update(bytes.subarray(bodyStart)), decipher.final()]).toString("utf8");
}
