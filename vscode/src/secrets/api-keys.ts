import type { ApiProvider } from "@ide-code-walkthrough/shared";

/** The subset of `vscode.SecretStorage` the keys use. */
export interface SecretVault {
  get(name: string): PromiseLike<string | undefined>;
  store(name: string, value: string): PromiseLike<void>;
  delete(name: string): PromiseLike<void>;
}

export type EnvironmentVariables = Readonly<Record<string, string | undefined>>;

const SECRET_PREFIX = "codeWalkthrough.apiKey.";

export const secretNameOf = (agent: ApiProvider["id"]): string => `${SECRET_PREFIX}${agent}`;

export type KeySource = "environment" | "secret-storage" | "none";

const presentOrUndefined = (text: string | undefined): string | undefined => {
  const trimmed = text?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
};
/** API keys live only in the vault; the provider's environment variable wins; nothing here logs or shows one. */
export class ApiKeys {
  readonly #vault: SecretVault;
  readonly #environment: EnvironmentVariables;

  constructor(vault: SecretVault, environment: EnvironmentVariables) {
    this.#vault = vault;
    this.#environment = environment;
  }

  #fromEnvironment(provider: ApiProvider): string | undefined {
    return provider.keyVariable === undefined ? undefined : presentOrUndefined(this.#environment[provider.keyVariable]);
  }

  async keyFor(provider: ApiProvider): Promise<string | undefined> {
    return this.#fromEnvironment(provider) ?? presentOrUndefined(await this.#vault.get(secretNameOf(provider.id)));
  }

  async sourceOf(provider: ApiProvider): Promise<KeySource> {
    if (this.#fromEnvironment(provider) !== undefined) {
      return "environment";
    }

    return presentOrUndefined(await this.#vault.get(secretNameOf(provider.id))) === undefined
      ? "none"
      : "secret-storage";
  }

  async set(provider: ApiProvider, key: string): Promise<void> {
    await this.#vault.store(secretNameOf(provider.id), key.trim());
  }

  async clear(provider: ApiProvider): Promise<void> {
    await this.#vault.delete(secretNameOf(provider.id));
  }
}
