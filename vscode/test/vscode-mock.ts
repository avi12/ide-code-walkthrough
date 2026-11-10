// A hand-written stand-in for the `vscode` module (vitest aliases `vscode` to this file). It implements only what the
// extension touches and records every call that matters, so a test can drive activation and read back what happened.

export class Uri {
  readonly scheme: string;
  readonly path: string;

  constructor(scheme: string, path: string) {
    this.scheme = scheme;
    this.path = path;
  }

  get fsPath(): string {
    return this.path;
  }

  static file(path: string): Uri {
    return new Uri("file", path);
  }

  static parse(text: string): Uri {
    const url = new URL(text);
    return new Uri(url.protocol.replace(":", ""), `${url.host}${url.pathname}`);
  }

  static joinPath(base: Uri, ...segments: string[]): Uri {
    const joined = [base.path, ...segments].join("/").replace(/\/+/g, "/");
    return new Uri(base.scheme, joined);
  }

  toString(): string {
    return `${this.scheme}://${this.path}`;
  }
}

export class ThemeColor {
  readonly id: string;

  constructor(id: string) {
    this.id = id;
  }
}

export class Position {
  readonly line: number;
  readonly character: number;

  constructor(line: number, character: number) {
    this.line = line;
    this.character = character;
  }
}

export class Range {
  readonly start: Position;
  readonly end: Position;

  constructor(startLine: number, startCharacter: number, endLine: number, endCharacter: number) {
    this.start = new Position(startLine, startCharacter);
    this.end = new Position(endLine, endCharacter);
  }
}

export const ViewColumn = { One: 1, Beside: -2 } as const;
export const OverviewRulerLane = { Left: 1, Center: 2, Right: 4 } as const;
export const TextEditorRevealType = { InCenterIfOutsideViewport: 2 } as const;
export const ConfigurationTarget = { Global: 1 } as const;
export const FileType = { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 } as const;

export interface Disposable {
  dispose(): void;
}

type MessageHandler = (data: unknown) => void;

export class FakeWebview {
  options: unknown;
  html = "";
  readonly cspSource = "fake-csp";
  readonly posted: unknown[] = [];
  #handler: MessageHandler | undefined;

  asWebviewUri(uri: Uri): Uri {
    return uri;
  }

  postMessage(message: unknown): Promise<boolean> {
    this.posted.push(message);
    return Promise.resolve(true);
  }

  onDidReceiveMessage(handler: MessageHandler): Disposable {
    this.#handler = handler;
    return { dispose: () => undefined };
  }

  /** What the page would send with `postMessage`. */
  receive(data: unknown): void {
    this.#handler?.(data);
  }

  postedOfType(type: string): unknown[] {
    return this.posted.filter((message) => typeof message === "object" && message !== null && Reflect.get(message, "type") === type);
  }
}

export class FakeWebviewView {
  readonly webview = new FakeWebview();
  #onDispose: (() => void) | undefined;

  onDidDispose(handler: () => void): Disposable {
    this.#onDispose = handler;
    return { dispose: () => undefined };
  }

  close(): void {
    this.#onDispose?.();
  }
}

export class FakeWebviewPanel {
  readonly webview = new FakeWebview();
  readonly viewType: string;
  title: string;
  readonly revealed: { column: number | undefined; preserveFocus: boolean | undefined }[] = [];
  #onDispose: (() => void) | undefined;

  constructor(viewType: string, title: string) {
    this.viewType = viewType;
    this.title = title;
  }

  reveal(column?: number, preserveFocus?: boolean): void {
    this.revealed.push({ column, preserveFocus });
  }

  onDidDispose(handler: () => void): Disposable {
    this.#onDispose = handler;
    return { dispose: () => undefined };
  }

  dispose(): void {
    this.#onDispose?.();
  }
}

export interface DecorationType extends Disposable {
  readonly options: Readonly<Record<string, unknown>>;
  isDisposed: boolean;
}

export interface DecorationCall {
  readonly options: Readonly<Record<string, unknown>>;
  readonly ranges: readonly Range[];
}

export class FakeDocument {
  readonly uri: Uri;
  readonly #lines: readonly string[];

  constructor(uri: Uri, lines: readonly string[]) {
    this.uri = uri;
    this.#lines = lines;
  }

  get lineCount(): number {
    return this.#lines.length;
  }

  lineAt(line: number): { text: string } {
    const text = this.#lines[line];
    if (text === undefined) {
      throw new RangeError(`Illegal value for line: ${line}`);
    }
    return { text };
  }
}

export class FakeTextEditor {
  readonly document: FakeDocument;
  readonly decorationCalls: DecorationCall[] = [];
  readonly revealed: Range[] = [];
  selection: { start: Position; end: Position; isEmpty: boolean };

  constructor(document: FakeDocument) {
    this.document = document;
    this.selection = { start: new Position(0, 0), end: new Position(0, 0), isEmpty: true };
  }

  setDecorations(type: DecorationType, ranges: readonly Range[]): void {
    this.decorationCalls.push({ options: type.options, ranges });
  }

  revealRange(range: Range): void {
    this.revealed.push(range);
  }

  select(start: Position, end: Position): void {
    this.selection = { start, end, isEmpty: start.line === end.line && start.character === end.character };
  }
}

type ViewProvider = { resolveWebviewView(view: FakeWebviewView, context: unknown, token: unknown): void };
type ConfigListener = (event: { affectsConfiguration(section: string): boolean }) => void;
type Handler = (...args: unknown[]) => unknown;
type QuickPickAnswer = (items: readonly unknown[]) => unknown;

interface Recorded {
  readonly info: string[];
  readonly warnings: string[];
  readonly executed: { command: string; args: readonly unknown[] }[];
  readonly contexts: Map<string, unknown>;
  readonly opened: string[];
  readonly quickPicks: { items: readonly unknown[]; options: unknown }[];
  readonly inputBoxes: unknown[];
}

const CONFIG_SECTION = "codeWalkthrough";

const emptyRecorded = (): Recorded => ({
  info: [],
  warnings: [],
  executed: [],
  contexts: new Map(),
  opened: [],
  quickPicks: [],
  inputBoxes: []
});

/** The fake's state and its controls; `reset()` returns everything to a window with one open folder and no files. */
class Fake {
  commands = new Map<string, Handler>();
  viewProviders = new Map<string, ViewProvider>();
  views = new Map<string, FakeWebviewView>();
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
  windowStateListeners: ((state: { focused: boolean }) => void)[] = [];

  reset(): void {
    this.commands = new Map();
    this.viewProviders = new Map();
    this.views = new Map();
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
    this.windowStateListeners = [];
    this.setConfig("padeReply.enabled", false);
  }

  /** The chat view VS Code would create when the sidebar first shows it. */
  resolveChatView(id = "codeWalkthrough.chat"): FakeWebviewView {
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

  setConfig(key: string, value: unknown): void {
    this.config.set(key, value);
    this.fireConfigChange();
  }

  fireConfigChange(): void {
    for (const listener of this.configListeners) {
      listener({ affectsConfiguration: (section) => section === CONFIG_SECTION || section.startsWith(`${CONFIG_SECTION}.`) });
    }
  }

  addFile(path: string, lines: readonly string[]): void {
    this.files.set(path, lines);
  }

  executedCommands(name: string): readonly (readonly unknown[])[] {
    return this.recorded.executed.filter((call) => call.command === name).map((call) => call.args);
  }
}

export const fake = new Fake();

export const commands = {
  registerCommand(name: string, handler: Handler): Disposable {
    fake.commands.set(name, handler);
    return { dispose: () => fake.commands.delete(name) };
  },
  async executeCommand(name: string, ...args: unknown[]): Promise<unknown> {
    fake.recorded.executed.push({ command: name, args });
    if (name === "setContext") {
      fake.recorded.contexts.set(String(args[0]), args[1]);
      return undefined;
    }
    const viewId = name.endsWith(".focus") ? name.slice(0, -".focus".length) : undefined;
    if (viewId !== undefined && fake.viewProviders.has(viewId)) {
      fake.resolveChatView(viewId);
      return undefined;
    }
    const handler = fake.commands.get(name);
    return handler === undefined ? undefined : await handler(...args);
  }
};

const takeQuickPick = (items: readonly unknown[], options: unknown): unknown => {
  fake.recorded.quickPicks.push({ items, options });
  const answer = fake.quickPickAnswers.shift();
  return answer === undefined ? undefined : answer(items);
};

export const window = {
  get activeTextEditor(): FakeTextEditor | undefined {
    return fake.activeTextEditor;
  },
  onDidChangeWindowState(listener: (state: { focused: boolean }) => void): Disposable {
    fake.windowStateListeners.push(listener);
    return {
      dispose: () => {
        fake.windowStateListeners = fake.windowStateListeners.filter((candidate) => candidate !== listener);
      }
    };
  },
  registerWebviewViewProvider(id: string, provider: ViewProvider): Disposable {
    fake.viewProviders.set(id, provider);
    return { dispose: () => fake.viewProviders.delete(id) };
  },
  createWebviewPanel(viewType: string, title: string, _show: unknown, options: unknown): FakeWebviewPanel {
    const panel = new FakeWebviewPanel(viewType, title);
    panel.webview.options = options;
    fake.panels.push(panel);
    return panel;
  },
  createTextEditorDecorationType(options: Readonly<Record<string, unknown>>): DecorationType {
    const type: DecorationType = {
      options,
      isDisposed: false,
      dispose: () => {
        type.isDisposed = true;
      }
    };
    fake.decorationTypes.push(type);
    return type;
  },
  showTextDocument(document: FakeDocument): Promise<FakeTextEditor> {
    const editor = new FakeTextEditor(document);
    fake.editors.push(editor);
    fake.activeTextEditor = editor;
    return Promise.resolve(editor);
  },
  showInformationMessage(message: string): Promise<undefined> {
    fake.recorded.info.push(message);
    return Promise.resolve(undefined);
  },
  showWarningMessage(message: string): Promise<undefined> {
    fake.recorded.warnings.push(message);
    return Promise.resolve(undefined);
  },
  showQuickPick(items: readonly unknown[], options: unknown): Promise<unknown> {
    return Promise.resolve(takeQuickPick(items, options));
  },
  showInputBox(options: unknown): Promise<string | undefined> {
    fake.recorded.inputBoxes.push(options);
    return Promise.resolve(fake.inputAnswers.shift());
  }
};

export const workspace = {
  get workspaceFolders(): { uri: Uri }[] | undefined {
    return fake.folders;
  },
  getConfiguration(section: string): { get(key: string): unknown; update(key: string, value: unknown): Promise<void> } {
    const full = (key: string): string => (section === CONFIG_SECTION ? key : `${section}.${key}`);
    return {
      get: (key) => fake.config.get(full(key)),
      update: (key, value) => {
        fake.setConfig(full(key), value);
        return Promise.resolve();
      }
    };
  },
  onDidChangeConfiguration(listener: ConfigListener): Disposable {
    fake.configListeners.push(listener);
    return {
      dispose: () => {
        fake.configListeners = fake.configListeners.filter((candidate) => candidate !== listener);
      }
    };
  },
  openTextDocument(uri: Uri): Promise<FakeDocument> {
    fake.recorded.opened.push(uri.path);
    const lines = fake.files.get(uri.path);
    return lines === undefined ? Promise.reject(new Error(`Cannot open ${uri.path}`)) : Promise.resolve(new FakeDocument(uri, lines));
  },
  asRelativePath(uri: Uri): string {
    const root = fake.folders?.[0]?.uri.path ?? "";
    return uri.path.startsWith(`${root}/`) ? uri.path.slice(root.length + 1) : uri.path;
  },
  fs: {
    readDirectory: (): Promise<[string, number][]> => Promise.resolve([]),
    stat: (): Promise<{ type: number }> => Promise.resolve({ type: FileType.File }),
    readFile: (): Promise<Uint8Array> => Promise.resolve(new Uint8Array())
  }
};

export const env = {
  openExternal(uri: Uri): Promise<boolean> {
    fake.externalOpened.push(uri.toString());
    return Promise.resolve(true);
  }
};

/** A stand-in `ExtensionContext`: the parts the extension reads, backed by plain maps. */
export class FakeContext {
  readonly extensionUri = Uri.file("/ext");
  readonly subscriptions: Disposable[] = [];
  readonly #secrets = new Map<string, string>();
  readonly #state = new Map<string, unknown>();
  readonly secrets = {
    get: (name: string): Promise<string | undefined> => Promise.resolve(this.#secrets.get(name)),
    store: (name: string, value: string): Promise<void> => {
      this.#secrets.set(name, value);
      return Promise.resolve();
    },
    delete: (name: string): Promise<void> => {
      this.#secrets.delete(name);
      return Promise.resolve();
    }
  };
  readonly workspaceState = {
    get: (key: string): unknown => this.#state.get(key),
    update: (key: string, value: unknown): Promise<void> => {
      this.#state.set(key, value);
      return Promise.resolve();
    }
  };
}
