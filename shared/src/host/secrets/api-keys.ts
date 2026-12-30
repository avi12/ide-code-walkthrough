import type { ApiProvider } from "@/shared/src/index.ts";
import { nonBlank } from "@/shared/src/text.ts";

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

/** API keys live only in the vault; the provider's environment variable wins; nothing here logs or shows one. */
export function createApiKeys({ vault, environment }: { vault: SecretVault; environment: EnvironmentVariables }) {
  return {
    async keyFor({ id, keyVariable }: ApiProvider) {
      const fromEnvironment = keyVariable === undefined ? undefined : nonBlank(environment[keyVariable]);
      return (fromEnvironment ?? nonBlank(await vault.get(secretNameOf(id))))?.trim();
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
