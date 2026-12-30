import { readFile } from "node:fs/promises";

import { osPlatformOf } from "@/shared/src/host/os-audio/system/platform.ts";
import { createSharedTurns } from "@/shared/src/node/turns/shared-turns.ts";

import { openWithKey, sealWithKey } from "./keyring/key-seal.ts";
import { systemKeyrings } from "./keyring/system-keyrings.ts";
import { createUserKey } from "./keyring/user-key.ts";
import { writeOwnerFile } from "./owner-file.ts";

const userKey = createUserKey({
  keyring: systemKeyrings[osPlatformOf(process.platform)],
  inTurn: createSharedTurns("sign-in-key")
});

/** What the name of a protected file ends with. */
export const PROTECTED_EXTENSION = ".sealed";

/** Writes `text` so that only this user can read it back. */
export async function writeProtectedFile({ file, text }: { file: string; text: string }) {
  await writeOwnerFile({
    file,
    text: sealWithKey({
      key: await userKey.findOrCreate(),
      text
    })
  });
}

/** The text of a protected file; fails when it is another user's, or was changed. */
export async function readProtectedFile(file: string) {
  const sealed = await readFile(file, "utf8");
  const key = await userKey.find();
  try {
    return openWithKey({
      key,
      sealed
    });
  } catch {
    return openWithKey({
      key: await userKey.findAgain(),
      sealed
    });
  }
}
