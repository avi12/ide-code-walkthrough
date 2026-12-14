// Loads the `msal-token` addon (`shared/msal`): the one way both IDEs reach `msalruntime.dll`.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { z } from "zod";

import { createGuard } from "@/shared/src/guard.ts";

export const MSAL_ADDON_FILE = "msal-token.node";

const COPY_FOLDER = path.join(tmpdir(), "ide-code-walkthrough");
const HASH_LENGTH = 16;

export interface TokenRequest {
  readonly runtimePath: string;
  readonly clientId: string;
  readonly authority: string;
  readonly scope: string;
}

const tokenAddonSchema = z.object({
  acquireToken: z.custom<(request: TokenRequest) => Promise<string>>(value => typeof value === "function")
});

export type TokenAddon = Readonly<z.infer<typeof tokenAddonSchema>>;

// A guard rather than a parse: what is loaded is handed on as it is, not copied
const isTokenAddon = createGuard(tokenAddonSchema);

/** A copy named by its contents is what gets loaded: Windows locks a loaded library, and a rebuild must replace it. */
function loadableCopy(file: string) {
  const hash = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, HASH_LENGTH);
  const copy = path.join(COPY_FOLDER, `msal-token-${hash}.node`);
  if (!existsSync(copy)) {
    mkdirSync(COPY_FOLDER, { recursive: true });
    copyFileSync(file, copy);
  }

  return copy;
}

export function loadTokenAddon(file: string) {
  const loaded: { exports: unknown } = {
    exports: {}
  };
  process.dlopen(loaded, loadableCopy(file));

  if (!isTokenAddon(loaded.exports)) {
    throw new Error(`${file} is not the msal-token addon`);
  }

  return loaded.exports;
}
