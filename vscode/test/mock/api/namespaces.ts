import type { FakeCommentThread, Handler } from "@/vscode/test/mock/api/state.ts";
import { fake } from "@/vscode/test/mock/api/state.ts";
import type { Range } from "@/vscode/test/mock/types/text.ts";
import type { Uri } from "@/vscode/test/mock/types/uri.ts";
import type { Disposable } from "@/vscode/test/mock/types/values.ts";

export const comments = {
  createCommentController() {
    return {
      options: undefined,
      commentingRangeProvider: undefined,
      createCommentThread(uri: Uri, range: Range) {
        const thread: FakeCommentThread = {
          uri,
          range,
          comments: [],
          isDisposed: false,
          dispose() {
            thread.isDisposed = true;
          }
        };
        fake.threads.push(thread);
        return thread;
      },
      dispose: () => undefined
    };
  }
};

/** No language models, so the tests offer only what they set up. */
export const languageModels = {
  selectChatModels: () => Promise.resolve([]),
  onDidChangeChatModels: () => ({ dispose() {} }) satisfies Disposable
};

export const extensions = { all: [] };

export const commands = {
  getCommands: () => Promise.resolve([...fake.commands.keys()]),
  registerCommand(name: string, handler: Handler) {
    fake.commands.set(name, handler);
    return { dispose: () => fake.commands.delete(name) } satisfies Disposable;
  },
  async executeCommand(name: string, ...args: unknown[]) {
    fake.recorded.executed.push({
      command: name,
      args
    });

    if (name === "setContext") {
      fake.recorded.contexts.set(String(args[0]), args[1]);
      return undefined;
    }

    const viewId = name.endsWith(".focus") ? name.slice(0, -".focus".length) : undefined;
    const isKnownView = viewId !== undefined && fake.viewProviders.has(viewId);
    if (isKnownView) {
      fake.resolveChatView(viewId);
      return undefined;
    }

    const handler = fake.commands.get(name);
    return (handler === undefined ? undefined : await handler(...args)) satisfies unknown;
  }
};

export const env = {
  openExternal(uri: Uri) {
    fake.externalOpened.push(uri.toString());
    return Promise.resolve(true);
  }
};
