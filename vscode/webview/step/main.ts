import { mount } from "svelte";

import { applyPageLocale } from "@/vscode/utils/page/locale.ts";
import App from "@/vscode/webview/step/App.svelte";

import "@/vscode/assets/base.css";

const target = document.getElementById("app");
if (!target) {
  throw new Error("The step page has no #app element");
}

applyPageLocale();
mount(App, { target });
