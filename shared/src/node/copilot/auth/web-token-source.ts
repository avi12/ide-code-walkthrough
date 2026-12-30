// Signs in to Microsoft's server itself, as any web app does (OAuth 2.0 with a code and PKCE): no Microsoft library and
// nothing of the operating system's, so it is the same everywhere
// https://learn.microsoft.com/entra/identity-platform/v2-oauth2-auth-code-flow
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";

import { z } from "zod";

import { COPILOT_CLIENT_ID, COPILOT_SCOPE } from "@/shared/src/node/copilot/hub/hub-protocol.ts";
import { appFolder } from "@/shared/src/node/files/app-folder.ts";
import { PROTECTED_EXTENSION } from "@/shared/src/node/files/protected-file.ts";
import { createSealedStore } from "@/shared/src/node/files/sealed-store.ts";
import type { SealedStore } from "@/shared/src/node/files/sealed-store.ts";
import { errorText } from "@/shared/src/text.ts";

import { accessToken, TokenResultKind } from "./access.ts";
import type { AccessTokenSource, TokenResult } from "./access.ts";
import { askAuthorizationCode } from "./authorization-code.ts";
import type { CodeRequest } from "./authorization-code.ts";

/** Personal Microsoft accounts. */
const SERVER = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
/** Microsoft's own blank page for apps that read the code off the address. */
const REDIRECT_URL = "https://login.microsoftonline.com/common/oauth2/nativeclient";
/** `offline_access` brings the refresh token, so a browser is needed only once. */
const SCOPE = `${COPILOT_SCOPE} offline_access`;
const VERIFIER_BYTES = 32;
const TIMEOUT_MS = 30_000;
const SIGN_IN_FILE = path.join(appFolder(), `microsoft-sign-in${PROTECTED_EXTENSION}`);

const signInSchema = z.object({ refreshToken: z.string().min(1) });
/** What a later token is asked with. Never logged, shown or put in an error message. */
export type MicrosoftSignIn = z.infer<typeof signInSchema>;

const tokensSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional()
});

/** What a token is asked with: the code of a sign-in, or the refresh token of the last one. */
type Grant =
  | {
      grant_type: "authorization_code";
      code: string;
      code_verifier: string;
      redirect_uri: string;
    }
  | {
      grant_type: "refresh_token";
      refresh_token: string;
    };

function unavailable(reason: string) {
  return {
    kind: TokenResultKind.UNAVAILABLE,
    reason
  } satisfies TokenResult;
}

export interface WebTokenSourceOptions {
  readonly store?: SealedStore<MicrosoftSignIn>;
  readonly askCode?: (request: CodeRequest) => Promise<string | undefined>;
  readonly fetch?: typeof globalThis.fetch;
}

/** A token for Copilot's chat, from Microsoft's own sign-in server. */
export function createWebTokenSource({
  store = createSealedStore({
    file: SIGN_IN_FILE,
    schema: signInSchema
  }),
  askCode = askAuthorizationCode,
  fetch = globalThis.fetch
}: WebTokenSourceOptions = {}) {
  /** The access token; undefined when the server does not take the grant. */
  async function exchange({ grant, signal }: { grant: Grant; signal: AbortSignal }) {
    const response = await fetch(`${SERVER}/token`, {
      method: "POST",
      body: new URLSearchParams({
        client_id: COPILOT_CLIENT_ID,
        scope: SCOPE,
        ...grant
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
    });
    const { data: tokens } = tokensSchema.safeParse(await response.json());
    if (tokens?.refresh_token !== undefined) {
      // Where it can't be kept safe it isn't kept: the browser's profile is still signed in, and is asked again
      await store.save({ refreshToken: tokens.refresh_token }).catch(() => {});
    }

    return tokens?.access_token;
  }

  async function refresh(signal: AbortSignal) {
    const kept = await store.load();
    if (kept === undefined) {
      return undefined;
    }

    const token = await exchange({
      grant: {
        grant_type: "refresh_token",
        refresh_token: kept.refreshToken
      },
      signal
    });
    if (token === undefined) {
      await store.forget();
    }

    return token;
  }

  async function signIn(signal: AbortSignal) {
    const verifier = randomBytes(VERIFIER_BYTES).toString("base64url");
    const question = new URLSearchParams({
      client_id: COPILOT_CLIENT_ID,
      scope: SCOPE,
      response_type: "code",
      redirect_uri: REDIRECT_URL,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      // Answers at once, also when nobody is signed in
      prompt: "none"
    });
    const code = await askCode({
      url: `${SERVER}/authorize?${question}`,
      redirectUrl: REDIRECT_URL,
      signal
    });
    return code === undefined
      ? undefined
      : exchange({
          grant: {
            grant_type: "authorization_code",
            code,
            code_verifier: verifier,
            redirect_uri: REDIRECT_URL
          },
          signal
        });
  }

  async function acquire(signal: AbortSignal) {
    try {
      const token = (await refresh(signal)) ?? (await signIn(signal));
      return token === undefined
        ? unavailable("Nobody is signed in to a personal Microsoft account")
        : ({
            kind: TokenResultKind.ACQUIRED,
            token: accessToken(token)
          } satisfies TokenResult);
    } catch (error) {
      return unavailable(errorText(error));
    }
  }

  return { acquire } satisfies AccessTokenSource;
}
