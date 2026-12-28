// Loads the `msal-token` addon (`shared/msal`): the one way both IDEs reach `msalruntime.dll`.
import { z } from "zod";

import { createGuard } from "@/shared/src/guard.ts";
import { nativeCopy } from "@/shared/src/node/native-copy.ts";

export const MSAL_ADDON_FILE = "msal-token.node";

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

export function loadTokenAddon(file: string) {
  const loaded: { exports: unknown } = {
    exports: {}
  };
  process.dlopen(loaded, nativeCopy(file));

  if (!isTokenAddon(loaded.exports)) {
    throw new Error(`${file} is not the msal-token addon`);
  }

  return loaded.exports;
}
