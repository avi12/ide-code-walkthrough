import type { ApiProvider } from "@/shared/src/index.ts";

/** The subset of `vscode.SecretStorage` the keys use. */
export interface SecretVault {
  get(name: string): PromiseLike<string | undefined>;
  store(name: string, value: string): PromiseLike<void>;
  delete(name: string): PromiseLike<void>;
}

export type EnvironmentVariables = Readonly<Record<string, string | undefined>>;

const SECRET_PREFIX = "codeWalkthrough.apiKey.";

export function secretNameOf(agent: ApiProvider["id"]) {
  return `${SECRET_PREFIX}${agent}`;
}

export const KeySource = {
  ENVIRONMENT: "environment",
  SECRET_STORAGE: "secret-storage",
  NONE: "none"
} as const;
export type KeySource = (typeof KeySource)[keyof typeof KeySource];

function presentOrUndefined(text: string | undefined) {
  const trimmed = text?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}
/** API keys live only in the vault; the provider's environment variable wins; nothing here logs or shows one. */
export function createApiKeys({ vault, environment }: { vault: SecretVault; environment: EnvironmentVariables }) {
  function fromEnvironment(provider: ApiProvider) {
    return provider.keyVariable === undefined ? undefined : presentOrUndefined(environment[provider.keyVariable]);
  }
  async function fromVault(provider: ApiProvider) {
    return presentOrUndefined(await vault.get(secretNameOf(provider.id)));
  }

  return {
    keyFor: async (provider: ApiProvider) => fromEnvironment(provider) ?? (await fromVault(provider)),
    async sourceOf(provider: ApiProvider) {
      if (fromEnvironment(provider) !== undefined) {
        return KeySource.ENVIRONMENT;
      }

      return (await fromVault(provider)) === undefined ? KeySource.NONE : KeySource.SECRET_STORAGE;
    },
    async set({ provider, key }: { provider: ApiProvider; key: string }) {
      await vault.store(secretNameOf(provider.id), key.trim());
    },
    async clear(provider: ApiProvider) {
      await vault.delete(secretNameOf(provider.id));
    }
  };
}

/** The API key store: what `createApiKeys` returns. */
export type ApiKeys = ReturnType<typeof createApiKeys>;
