import { mount } from "svelte";

import { pageRoot } from "@/vscode/webview/page-root.svelte.ts";
import App from "@/vscode/webview/step/App.svelte";

import "@/vscode/assets/base.css";

mount(App, { target: pageRoot() });
