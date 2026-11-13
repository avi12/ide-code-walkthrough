import { GeminiApiKey } from "@ide-code-walkthrough/shared/voice";

import type { EnvironmentVariables, SecretVault } from "@/vscode/src/secrets/api-keys.ts";

export const GEMINI_KEY_VARIABLE = "GEMINI_API_KEY";
export const GEMINI_KEY_SECRET = "codeWalkthrough.geminiLiveKey";

/** Where the Gemini key came from: the environment wins, as in the reference. */
export type GeminiKeySource = "environment" | "secret-storage";

export type KeyLookup =
  | {
      readonly kind: "found";
      readonly key: GeminiApiKey;
      readonly source: GeminiKeySource;
    }
  | { readonly kind: "missing" };

const keyOrUndefined = (text: string | undefined) => {
  const trimmed = text?.trim();
  return (trimmed === undefined || trimmed === "" ? undefined : new GeminiApiKey(trimmed)) satisfies
    | GeminiApiKey
    | undefined;
};

/** The Gemini Live key: `GEMINI_API_KEY` if set, otherwise the one in secret storage. Never in settings. */
export class GeminiKeys {
  readonly #vault: SecretVault;
  readonly #environment: EnvironmentVariables;

  constructor(vault: SecretVault, environment: EnvironmentVariables) {
    this.#vault = vault;
    this.#environment = environment;
  }

  async lookup() {
    const fromEnvironment = keyOrUndefined(this.#environment[GEMINI_KEY_VARIABLE]);
    if (fromEnvironment !== undefined) {
      return {
        kind: "found",
        key: fromEnvironment,
        source: "environment"
      } satisfies KeyLookup;
    }

    const stored = keyOrUndefined(await this.#vault.get(GEMINI_KEY_SECRET));
    return (
      stored === undefined
        ? { kind: "missing" }
        : {
            kind: "found",
            key: stored,
            source: "secret-storage"
          }
    ) satisfies KeyLookup;
  }

  async set(key: string) {
    await this.#vault.store(GEMINI_KEY_SECRET, key.trim());
  }

  async clear() {
    await this.#vault.delete(GEMINI_KEY_SECRET);
  }
}
