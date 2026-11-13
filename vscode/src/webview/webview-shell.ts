import { randomBytes } from "node:crypto";

import * as vscode from "vscode";

import { newNonce, webviewHtml } from "./html.ts";

export const WEBVIEW_PAGES = ["chat"] as const;
export type WebviewPage = (typeof WEBVIEW_PAGES)[number];

const PAGE_TITLES: Readonly<Record<WebviewPage, string>> = { chat: "Code Walkthrough" };

export function webviewRoot(extensionUri: vscode.Uri) {
  return vscode.Uri.joinPath(extensionUri, "out", "webview");
}

export function webviewOptions(extensionUri: vscode.Uri) {
  return {
    enableScripts: true,
    localResourceRoots: [webviewRoot(extensionUri)]
  } satisfies vscode.WebviewOptions;
}

/** The page's HTML: its bundle and stylesheet from `out/webview`, under a nonce-only script policy. */
export function shellFor({
  webview,
  extensionUri,
  page
}: {
  webview: vscode.Webview;
  extensionUri: vscode.Uri;
  page: WebviewPage;
}) {
  function asUri(file: string) {
    return webview.asWebviewUri(vscode.Uri.joinPath(webviewRoot(extensionUri), file)).toString();
  }
  return webviewHtml({
    nonce: newNonce(() => randomBytes(1)[0] ?? 0),
    cspSource: webview.cspSource,
    scriptUri: asUri(`${page}.js`),
    styleUri: asUri(`${page}.css`),
    title: PAGE_TITLES[page]
  });
}
