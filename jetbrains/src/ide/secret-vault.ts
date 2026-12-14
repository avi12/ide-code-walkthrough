import type { SecretVault } from "@ide-code-walkthrough/shared/host/secrets";
import { PasswordCredential } from "intellij-svelte/web-apis";

/** The part of the web's `navigator.credentials` the keys use. */
export interface PasswordStore {
  get(options: { password: true; id: string }): Promise<{ readonly password: string } | null>;
  store(credential: PasswordCredential): Promise<unknown>;
  delete(id: string): Promise<void>;
}

/** API keys in the IDE's password store (the system keychain), under the plugin's id. */
export function secretVault(store: PasswordStore) {
  return {
    async get(name) {
      const credential = await store.get({
        password: true,
        id: name
      });
      return credential?.password;
    },
    async store(name, value) {
      await store.store(
        new PasswordCredential({
          id: name,
          password: value
        })
      );
    },
    delete: name => store.delete(name)
  } satisfies SecretVault;
}
