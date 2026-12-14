import { Uri } from "@/vscode/test/mock/types/uri.ts";
import type { Disposable } from "@/vscode/test/mock/types/values.ts";

/** A stand-in `ExtensionContext`: the parts the extension reads, backed by plain maps. */
export class FakeContext {
  readonly extensionUri = Uri.file("/ext");
  readonly globalStorageUri = Uri.file("/global");
  readonly subscriptions: Disposable[] = [];
  readonly #secrets = new Map<string, string>();
  readonly #state = new Map<string, unknown>();
  readonly secrets = {
    get: (name: string) => Promise.resolve(this.#secrets.get(name)),
    store: (name: string, value: string) => {
      this.#secrets.set(name, value);
      return Promise.resolve();
    },
    delete: (name: string) => {
      this.#secrets.delete(name);
      return Promise.resolve();
    }
  };
  readonly globalState = {
    get: (key: string) => this.#state.get(key),
    update: (key: string, value: unknown) => {
      this.#state.set(key, value);
      return Promise.resolve();
    }
  };
  readonly workspaceState = {
    get: (key: string) => this.#state.get(key),
    update: (key: string, value: unknown) => {
      this.#state.set(key, value);
      return Promise.resolve();
    }
  };
}
