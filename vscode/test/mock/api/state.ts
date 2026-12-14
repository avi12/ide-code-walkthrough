import type { DecorationType, FakeTextEditor } from "@/vscode/test/mock/api/editor.ts";
import type { FakeWebviewPanel } from "@/vscode/test/mock/api/webview.ts";
import { FakeWebviewView } from "@/vscode/test/mock/api/webview.ts";
import type { Range } from "@/vscode/test/mock/types/text.ts";
import { Uri } from "@/vscode/test/mock/types/uri.ts";
import type { MarkdownString } from "@/vscode/test/mock/types/values.ts";

export interface FakeCommentThread {
  readonly uri: Uri;
  readonly range: Range;
  label?: string;
  contextValue?: string;
  comments: readonly { readonly body: MarkdownString }[];
  isDisposed: boolean;
  dispose(): void;
}

export interface ViewProvider {
  resolveWebviewView(view: FakeWebviewView, context: unknown, token: unknown): void;
}

export type ConfigListener = (event: { affectsConfiguration(section: string): boolean }) => void;

export type Handler = (...args: unknown[]) => unknown;

type QuickPickAnswer = (items: readonly unknown[]) => unknown;

interface Recorded {
  readonly info: string[];
  readonly warnings: string[];
  readonly executed: {
    command: string;
    args: readonly unknown[];
  }[];
  readonly contexts: Map<string, unknown>;
  readonly opened: string[];
  readonly quickPicks: {
    items: readonly unknown[];
    options: unknown;
  }[];
  readonly inputBoxes: unknown[];
}

export const CONFIG_SECTION = "codeWalkthrough";

function emptyRecorded() {
  return {
    info: [],
    warnings: [],
    executed: [],
    contexts: new Map(),
    opened: [],
    quickPicks: [],
    inputBoxes: []
  } satisfies Recorded;
}

/** A status bar item as the fake keeps it, to read what it shows. */
export interface FakeStatusItem {
  text: string;
  tooltip: unknown;
  command: unknown;
  isShown: boolean;
  show(): void;
  hide(): void;
  dispose(): void;
}

/** The fake's state and its controls; `reset()` returns everything to a window with one open folder and no files. */
class Fake {
  commands = new Map<string, Handler>();
  viewProviders = new Map<string, ViewProvider>();
  views = new Map<string, FakeWebviewView>();
  treeViews = new Set<string>();
  statusItems = new Map<string, FakeStatusItem>();
  threads: FakeCommentThread[] = [];
  panels: FakeWebviewPanel[] = [];
  editors: FakeTextEditor[] = [];
  decorationTypes: DecorationType[] = [];
  files = new Map<string, readonly string[]>();
  config = new Map<string, unknown>();
  configListeners: ConfigListener[] = [];
  folders: { uri: Uri }[] | undefined = [{ uri: Uri.file("/work") }];
  activeTextEditor: FakeTextEditor | undefined;
  recorded: Recorded = emptyRecorded();
  quickPickAnswers: QuickPickAnswer[] = [];
  inputAnswers: (string | undefined)[] = [];
  externalOpened: string[] = [];
  contentProviders = new Map<string, { provideTextDocumentContent(uri: Uri): string }>();
  writtenFiles = new Map<string, string>();
  windowStateListeners: ((state: { focused: boolean }) => void)[] = [];

  reset() {
    this.commands = new Map();
    this.viewProviders = new Map();
    this.views = new Map();
    this.treeViews = new Set();
    this.statusItems = new Map();
    this.threads = [];
    this.panels = [];
    this.editors = [];
    this.decorationTypes = [];
    this.files = new Map();
    this.config = new Map();
    this.configListeners = [];
    this.folders = [{ uri: Uri.file("/work") }];
    this.activeTextEditor = undefined;
    this.recorded = emptyRecorded();
    this.quickPickAnswers = [];
    this.inputAnswers = [];
    this.externalOpened = [];
    this.contentProviders = new Map();
    this.writtenFiles = new Map();
    this.windowStateListeners = [];
    this.setConfig({
      key: "padeReply.enabled",
      value: false
    });
  }

  /** The chat view VS Code would create when the sidebar first shows it. */
  resolveChatView(id = "codeWalkthrough.chatView") {
    const existing = this.views.get(id);
    if (existing !== undefined) {
      return existing;
    }

    const provider = this.viewProviders.get(id);
    if (provider === undefined) {
      throw new Error(`No view provider registered for ${id}`);
    }

    const view = new FakeWebviewView();
    this.views.set(id, view);
    provider.resolveWebviewView(view, {}, {});
    return view;
  }

  setConfig({ key, value }: { key: string; value: unknown }) {
    this.config.set(key, value);
    this.fireConfigChange();
  }

  fireConfigChange() {
    for (const listener of this.configListeners) {
      listener({
        affectsConfiguration: section => section === CONFIG_SECTION || section.startsWith(`${CONFIG_SECTION}.`)
      });
    }
  }

  addFile({ path, lines }: { path: string; lines: readonly string[] }) {
    this.files.set(path, lines);
  }

  executedCommands(name: string) {
    return this.recorded.executed.filter(call => call.command === name).map(call => call.args);
  }
}

export const fake = new Fake();
