import type { ApiProvider } from "@ide-code-walkthrough/shared";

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

export type KeySource = "environment" | "secret-storage" | "none";

function presentOrUndefined(text: string | undefined) {
  const trimmed = text?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}
/** API keys live only in the vault; the provider's environment variable wins; nothing here logs or shows one. */
export class ApiKeys {
  readonly #vault: SecretVault;
  readonly #environment: EnvironmentVariables;

  constructor(vault: SecretVault, environment: EnvironmentVariables) {
    this.#vault = vault;
    this.#environment = environment;
  }

  #fromEnvironment(provider: ApiProvider) {
    return provider.keyVariable === undefined ? undefined : presentOrUndefined(this.#environment[provider.keyVariable]);
  }

  async keyFor(provider: ApiProvider) {
    return this.#fromEnvironment(provider) ?? presentOrUndefined(await this.#vault.get(secretNameOf(provider.id)));
  }

  async sourceOf(provider: ApiProvider) {
    if (this.#fromEnvironment(provider) !== undefined) {
      return "environment" satisfies KeySource;
    }

    return (
      presentOrUndefined(await this.#vault.get(secretNameOf(provider.id))) === undefined ? "none" : "secret-storage"
    ) satisfies KeySource;
  }

  async set({ provider, key }: { provider: ApiProvider; key: string }) {
    await this.#vault.store(secretNameOf(provider.id), key.trim());
  }

  async clear(provider: ApiProvider) {
    await this.#vault.delete(secretNameOf(provider.id));
  }
}
