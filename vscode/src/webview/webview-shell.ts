import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import { newNonce, webviewHtml } from "./html.ts";

export const WEBVIEW_PAGES = ["chat", "step"] as const;
export type WebviewPage = (typeof WEBVIEW_PAGES)[number];

const PAGE_TITLES: Readonly<Record<WebviewPage, string>> = { chat: "Code Walkthrough", step: "Walkthrough step" };

export const webviewRoot = (extensionUri: vscode.Uri): vscode.Uri => vscode.Uri.joinPath(extensionUri, "out", "webview");

export const webviewOptions = (extensionUri: vscode.Uri): vscode.WebviewOptions => ({
  enableScripts: true,
  localResourceRoots: [webviewRoot(extensionUri)]
});

/** The page's HTML: its bundle and stylesheet from `out/webview`, under a nonce-only script policy. */
export const shellFor = (webview: vscode.Webview, extensionUri: vscode.Uri, page: WebviewPage): string => {
  const asUri = (file: string): string => webview.asWebviewUri(vscode.Uri.joinPath(webviewRoot(extensionUri), file)).toString();
  return webviewHtml({
    nonce: newNonce(() => randomBytes(1)[0] ?? 0),
    cspSource: webview.cspSource,
    scriptUri: asUri(`${page}.js`),
    styleUri: asUri(`${page}.css`),
    title: PAGE_TITLES[page]
  });
};
