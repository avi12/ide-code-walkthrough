/** What a development server hands a module that takes the update of its dependencies (Vite's `import.meta.hot`). */
interface ImportMeta {
  readonly hot?: {
    accept(dependencies: readonly string[], callback: (modules: readonly unknown[]) => void): void;
  };
}
