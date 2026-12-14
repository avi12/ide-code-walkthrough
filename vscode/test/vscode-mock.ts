// A hand-written stand-in for the `vscode` module (vitest aliases `vscode` to this file). It implements only what the
// extension touches and records every call that matters, so a test can drive activation and read back what happened.
// The parts live in `./mock/`, one concern per file.
export * from "@/vscode/test/mock/api/context.ts";
export * from "@/vscode/test/mock/api/editor.ts";
export * from "@/vscode/test/mock/types/enums.ts";
export { commands, comments, env, extensions, languageModels as lm } from "@/vscode/test/mock/api/namespaces.ts";
export { fake } from "@/vscode/test/mock/api/state.ts";
export type { FakeCommentThread } from "@/vscode/test/mock/api/state.ts";
export * from "@/vscode/test/mock/types/text.ts";
export * from "@/vscode/test/mock/types/uri.ts";
export * from "@/vscode/test/mock/types/values.ts";
export { FakeWebview, FakeWebviewPanel, FakeWebviewView, fieldOf } from "@/vscode/test/mock/api/webview.ts";
export { window } from "@/vscode/test/mock/api/window.ts";
export { workspace } from "@/vscode/test/mock/api/workspace.ts";
