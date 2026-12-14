export class CancellationTokenSource {
  readonly token = {
    isCancellationRequested: false,
    onCancellationRequested: () => ({ dispose() {} })
  };

  cancel() {
    this.token.isCancellationRequested = true;
  }

  dispose() {}
}

export class ThemeColor {
  readonly id: string;

  constructor(id: string) {
    this.id = id;
  }
}

export class MarkdownString {
  supportHtml = false;
  isTrusted: unknown;

  constructor(readonly value: string) {}
}

export class TreeItem {
  constructor(
    readonly label: string,
    readonly collapsibleState: number
  ) {}
}

export class EventEmitter<T> {
  #listeners: ((value: T) => void)[] = [];
  readonly event = (listener: (value: T) => void) => {
    this.#listeners.push(listener);
    return { dispose: () => undefined };
  };

  fire(value: T) {
    for (const listener of this.#listeners) {
      listener(value);
    }
  }

  dispose() {
    this.#listeners = [];
  }
}

export interface Disposable {
  dispose(): void;
}

export class ThemeIcon {
  constructor(readonly id: string) {}
}
