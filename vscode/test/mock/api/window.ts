import type { DecorationType, FakeDocument } from "@/vscode/test/mock/api/editor.ts";
import { FakeTextEditor } from "@/vscode/test/mock/api/editor.ts";
import { fake } from "@/vscode/test/mock/api/state.ts";
import type { FakeStatusItem, ViewProvider } from "@/vscode/test/mock/api/state.ts";
import { FakeWebviewPanel } from "@/vscode/test/mock/api/webview.ts";
import { ColorThemeKind } from "@/vscode/test/mock/types/enums.ts";
import type { Disposable } from "@/vscode/test/mock/types/values.ts";

function takeQuickPick({ items, options }: { items: readonly unknown[]; options: unknown }) {
  fake.recorded.quickPicks.push({
    items,
    options
  });
  const answer = fake.quickPickAnswers.shift();
  return (answer === undefined ? undefined : answer(items)) satisfies unknown;
}

function emit(listeners: readonly (() => void)[]) {
  for (const listener of listeners) {
    listener();
  }
}

const NO_ITEMS: readonly unknown[] = [];

function isButtonPress(answer: unknown) {
  return typeof answer === "object" && answer !== null && "button" in answer;
}

export const window = {
  activeColorTheme: {
    kind: ColorThemeKind.Dark
  },
  get activeTextEditor() {
    return fake.activeTextEditor;
  },
  onDidChangeWindowState(listener: (state: { focused: boolean }) => void) {
    fake.windowStateListeners.push(listener);
    return {
      dispose() {
        fake.windowStateListeners = fake.windowStateListeners.filter(candidate => candidate !== listener);
      }
    } satisfies Disposable;
  },
  createTreeView(id: string) {
    fake.treeViews.add(id);
    return {
      visible: false,
      onDidChangeVisibility: () => ({ dispose: () => undefined }),
      onDidChangeCheckboxState: () => ({ dispose: () => undefined }),
      reveal: () => Promise.resolve(),
      dispose: () => fake.treeViews.delete(id)
    };
  },
  createInputBox() {
    const hidden: (() => void)[] = [];
    const accepted: (() => void)[] = [];
    const box: Record<string, unknown> = {
      onDidAccept: (listener: () => void) => accepted.push(listener),
      onDidTriggerButton: () => ({ dispose: () => undefined }),
      onDidChangeValue: () => ({ dispose: () => undefined }),
      onDidHide: (listener: () => void) => hidden.push(listener),
      show() {
        fake.recorded.inputBoxes.push(box);
        const answer = fake.inputAnswers.shift();
        if (answer !== undefined) {
          box["value"] = answer;
          queueMicrotask(() => emit(accepted));
          return;
        }

        queueMicrotask(() => emit(hidden));
      },
      hide: () => emit(hidden),
      dispose: () => undefined
    };
    return box;
  },
  createStatusBarItem(id: string) {
    const item: FakeStatusItem = {
      text: "",
      tooltip: undefined,
      command: undefined,
      isShown: false,
      show() {
        item.isShown = true;
      },
      hide() {
        item.isShown = false;
      },
      dispose() {
        fake.statusItems.delete(id);
      }
    };
    fake.statusItems.set(id, item);
    return item;
  },
  registerWebviewViewProvider(id: string, provider: ViewProvider) {
    fake.viewProviders.set(id, provider);
    return { dispose: () => fake.viewProviders.delete(id) } satisfies Disposable;
  },
  createWebviewPanel(viewType: string, title: string, _show: unknown, options: unknown) {
    const panel = new FakeWebviewPanel(viewType, title);
    panel.webview.options = options;
    fake.panels.push(panel);
    return panel;
  },
  createTextEditorDecorationType(options: Readonly<Record<string, unknown>>) {
    const type: DecorationType = {
      options,
      isDisposed: false,
      dispose() {
        type.isDisposed = true;
      }
    };
    fake.decorationTypes.push(type);
    return type;
  },
  onDidChangeVisibleTextEditors() {
    return { dispose: () => undefined };
  },
  showTextDocument(document: FakeDocument) {
    const editor = new FakeTextEditor(document);
    fake.editors.push(editor);
    fake.activeTextEditor = editor;
    return Promise.resolve(editor);
  },
  showInformationMessage(message: string) {
    fake.recorded.info.push(message);
    return Promise.resolve(undefined);
  },
  showWarningMessage(message: string) {
    fake.recorded.warnings.push(message);
    return Promise.resolve(undefined);
  },
  withProgress: (_options: unknown, task: () => Promise<unknown>) => task(),
  showQuickPick(items: readonly unknown[], options: unknown) {
    return Promise.resolve(
      takeQuickPick({
        items,
        options
      })
    );
  },
  // A quick pick the code drives itself. With an answer waiting it is a list as `showQuickPick`'s is, answered with an
  // item, with `{ item, button }` for an item's button, or with nothing, which dismisses it. Otherwise it stays open
  createQuickPick() {
    const accepted: (() => void)[] = [];
    const triggered: ((press: unknown) => void)[] = [];
    const hidden: (() => void)[] = [];
    const picker = {
      title: "",
      items: NO_ITEMS,
      selectedItems: NO_ITEMS,
      buttons: NO_ITEMS,
      busy: false,
      onDidTriggerButton: () => ({ dispose: () => undefined }),
      onDidTriggerItemButton: (listener: (press: unknown) => void) => triggered.push(listener),
      onDidAccept: (listener: () => void) => accepted.push(listener),
      onDidHide: (listener: () => void) => hidden.push(listener),
      show() {
        if (fake.quickPickAnswers.length === 0) {
          return;
        }

        const answer = takeQuickPick({
          items: picker.items,
          options: {
            title: picker.title
          }
        });
        queueMicrotask(() => {
          if (answer === undefined) {
            emit(hidden);
            return;
          }

          if (isButtonPress(answer)) {
            for (const listener of triggered) {
              listener(answer);
            }
            return;
          }

          picker.selectedItems = [answer];
          emit(accepted);
        });
      },
      hide: () => emit(hidden),
      dispose: () => undefined
    };
    return picker;
  },
  showInputBox(options: unknown) {
    fake.recorded.inputBoxes.push(options);
    return Promise.resolve(fake.inputAnswers.shift());
  }
};
