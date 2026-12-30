import { mount } from "svelte";

import App from "@/vscode/webview/chat/App.svelte";
import { pageRoot } from "@/vscode/webview/page-root.svelte.ts";

import "@/vscode/assets/base.css";

mount(App, { target: pageRoot() });
