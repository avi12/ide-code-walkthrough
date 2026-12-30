// Signs in to Microsoft's server itself, as any web app does (OAuth 2.0 with a code and PKCE): no Microsoft library and
// nothing of the operating system's, so it is the same everywhere
// https://learn.microsoft.com/entra/identity-platform/v2-oauth2-auth-code-flow
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";

import { z } from "zod";

import { translate } from "@/shared/src/i18n/index.ts";
import { isUnsentError, NetworkLoss } from "@/shared/src/net/network-failure.ts";
import { COPILOT_CLIENT_ID, COPILOT_SCOPE } from "@/shared/src/node/copilot/hub/hub-protocol.ts";
import { appFolder } from "@/shared/src/node/files/app-folder.ts";
import { PROTECTED_EXTENSION } from "@/shared/src/node/files/protected-file.ts";
import { createSealedStore } from "@/shared/src/node/files/sealed-store.ts";
import type { SealedStore } from "@/shared/src/node/files/sealed-store.ts";
import { errorText } from "@/shared/src/text.ts";

import { accessToken, TokenResultKind } from "./access.ts";
import type { AccessTokenSource, TokenResult } from "./access.ts";
import { askAuthorizationCode, openSignIn } from "./authorization-code.ts";
import type { CodeRequest } from "./authorization-code.ts";

export const MICROSOFT_NAME = "Microsoft";

/** Personal Microsoft accounts. */
const SERVER = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
/** Microsoft's own blank page for apps that read the code off the address. */
const REDIRECT_URL = "https://login.microsoftonline.com/common/oauth2/nativeclient";
/** `offline_access` brings the refresh token, so a browser is needed only once. */
const SCOPE = `${COPILOT_SCOPE} offline_access`;
const VERIFIER_BYTES = 32;
const TIMEOUT_MS = 30_000;
/** What the server answers to a code or a refresh token it does not take (RFC 6749, 5.2). */
const GRANT_REFUSED = 400;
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

const SIGNED_OUT = { kind: TokenResultKind.SIGNED_OUT } satisfies TokenResult;

/** Where the server is asked for a code; `verifier` proves later that the code was asked from here. */
function authorizeUrl({ verifier, ...options }: { verifier: string; prompt?: "none" }) {
  const question = new URLSearchParams({
    client_id: COPILOT_CLIENT_ID,
    scope: SCOPE,
    response_type: "code",
    redirect_uri: REDIRECT_URL,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    ...options
  });
  return `${SERVER}/authorize?${question}`;
}

function newVerifier() {
  return randomBytes(VERIFIER_BYTES).toString("base64url");
}

export interface WebTokenSourceOptions {
  readonly store?: SealedStore<MicrosoftSignIn>;
  readonly askCode?: (request: CodeRequest) => Promise<string | undefined>;
  readonly openWindow?: (request: CodeRequest) => Promise<void>;
  readonly fetch?: typeof globalThis.fetch;
}

/**
 * A token for Copilot's chat, from Microsoft's own sign-in server, for the account the user signed in to with `signIn`.
 * Until then nobody is signed in, whomever the computer knows.
 */
export function createWebTokenSource({
  store = createSealedStore({
    file: SIGN_IN_FILE,
    schema: signInSchema
  }),
  askCode = askAuthorizationCode,
  openWindow = openSignIn,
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
    if (response.status === GRANT_REFUSED) {
      return undefined;
    }

    if (!response.ok) {
      throw new Error(translate("sign_in_site_silent"));
    }

    const tokens = tokensSchema.parse(await response.json());
    if (tokens.refresh_token !== undefined) {
      await store.save({ refreshToken: tokens.refresh_token });
    }

    return tokens.access_token;
  }

  /** A token for whomever the browser is signed in to; undefined when that is nobody. */
  async function askBrowser(signal: AbortSignal) {
    const verifier = newVerifier();
    const code = await askCode({
      // Answers at once, also when nobody is signed in
      url: authorizeUrl({
        verifier,
        prompt: "none"
      }),
      signedInUrl: REDIRECT_URL,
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

  return {
    async acquire(signal) {
      try {
        const kept = await store.load();
        if (kept === undefined) {
          return SIGNED_OUT;
        }

        const renewed = await exchange({
          grant: {
            grant_type: "refresh_token",
            refresh_token: kept.refreshToken
          },
          signal
        });
        const token = renewed ?? (await askBrowser(signal));
        if (token === undefined) {
          await store.forget();
          return SIGNED_OUT;
        }

        return {
          kind: TokenResultKind.ACQUIRED,
          token: accessToken(token)
        };
      } catch (error) {
        return {
          kind: TokenResultKind.UNAVAILABLE,
          reason: translate("sign_in_failed", [errorText(error), MICROSOFT_NAME]),
          network: isUnsentError(error) ? NetworkLoss.UNSENT : undefined
        };
      }
    },
    /**
     * Signs in, and keeps what later tokens are asked with. Microsoft's own sign-in opens in a window, unless our browser
     * profile, or Windows through Edge, already knows who it is.
     */
    async signIn(signal: AbortSignal) {
      const known = await askBrowser(signal);
      if (known !== undefined) {
        return;
      }

      await openWindow({
        url: authorizeUrl({ verifier: newVerifier() }),
        signedInUrl: REDIRECT_URL,
        signal
      });
      const token = await askBrowser(signal);
      if (token === undefined) {
        throw new Error(translate("sign_in_nobody"));
      }
    }
  } satisfies AccessTokenSource & { signIn: (signal: AbortSignal) => Promise<void> };
}

/** The user's Microsoft account, as `createWebTokenSource` keeps it. */
export type MicrosoftAccount = ReturnType<typeof createWebTokenSource>;
