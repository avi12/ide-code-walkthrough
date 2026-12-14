import { FakeDocument } from "@/vscode/test/mock/api/editor.ts";
import { CONFIG_SECTION, fake } from "@/vscode/test/mock/api/state.ts";
import type { ConfigListener } from "@/vscode/test/mock/api/state.ts";
import { FileType } from "@/vscode/test/mock/types/enums.ts";
import type { Uri } from "@/vscode/test/mock/types/uri.ts";
import type { Disposable } from "@/vscode/test/mock/types/values.ts";

export const workspace = {
  get workspaceFolders() {
    return fake.folders;
  },
  getConfiguration(section: string) {
    function full(key: string) {
      return section === CONFIG_SECTION ? key : `${section}.${key}`;
    }
    return {
      get: key => fake.config.get(full(key)),
      update(key, value) {
        fake.setConfig({
          key: full(key),
          value
        });
        return Promise.resolve();
      }
    } satisfies {
      get(key: string): unknown;
      update(key: string, value: unknown): Promise<void>;
    };
  },
  onDidChangeConfiguration(listener: ConfigListener) {
    fake.configListeners.push(listener);
    return {
      dispose() {
        fake.configListeners = fake.configListeners.filter(candidate => candidate !== listener);
      }
    } satisfies Disposable;
  },
  registerTextDocumentContentProvider(scheme: string, provider: { provideTextDocumentContent(uri: Uri): string }) {
    fake.contentProviders.set(scheme, provider);
    return { dispose: () => fake.contentProviders.delete(scheme) } satisfies Disposable;
  },
  openTextDocument(uri: Uri) {
    fake.recorded.opened.push(uri.path);
    const provided = fake.contentProviders.get(uri.scheme)?.provideTextDocumentContent(uri);
    const lines = provided === undefined ? fake.files.get(uri.path) : provided.split("\n");
    return (
      lines === undefined
        ? Promise.reject(new Error(`Cannot open ${uri.path}`))
        : Promise.resolve(new FakeDocument(uri, lines))
    ) satisfies Promise<FakeDocument>;
  },
  onDidSaveTextDocument() {
    return { dispose: () => undefined } satisfies Disposable;
  },
  createFileSystemWatcher() {
    function none() {
      return { dispose: () => undefined } satisfies Disposable;
    }
    return {
      onDidChange: none,
      onDidCreate: none,
      onDidDelete: none,
      dispose: () => undefined
    };
  },
  asRelativePath(uri: Uri) {
    const root = fake.folders?.[0]?.uri.path ?? "";
    return uri.path.startsWith(`${root}/`) ? uri.path.slice(root.length + 1) : uri.path;
  },
  fs: {
    createDirectory: () => Promise.resolve(),
    writeFile(uri: Uri, bytes: Uint8Array) {
      fake.writtenFiles.set(uri.path, new TextDecoder().decode(bytes));
      return Promise.resolve();
    },
    readDirectory: () => Promise.resolve([]),
    stat: () =>
      Promise.resolve({
        type: FileType.File,
        size: 0
      }),
    readFile: () => Promise.resolve(new Uint8Array())
  }
};
