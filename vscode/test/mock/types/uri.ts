export class Uri {
  readonly scheme: string;
  readonly path: string;

  constructor(scheme: string, path: string) {
    this.scheme = scheme;
    this.path = path;
  }

  get fsPath() {
    return this.path;
  }

  static file(path: string) {
    return new Uri("file", path);
  }

  static parse(text: string) {
    const url = new URL(text);
    return new Uri(url.protocol.replace(":", ""), `${url.host}${url.pathname}`);
  }

  static joinPath(base: Uri, ...segments: string[]) {
    const joined = [base.path, ...segments].join("/").replace(/\/+/g, "/");
    return new Uri(base.scheme, joined);
  }

  static from({ scheme, path }: { scheme: string; path: string }) {
    return new Uri(scheme, path);
  }

  with({ path }: { path: string }) {
    return new Uri(this.scheme, path);
  }

  toString() {
    return `${this.scheme}://${this.path}`;
  }
}

export class RelativePattern {
  readonly base: Uri;
  readonly pattern: string;

  constructor(base: Uri, pattern: string) {
    this.base = base;
    this.pattern = pattern;
  }
}
