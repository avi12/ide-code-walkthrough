// A lint-like check: every control the user operates in the plugin's screens has a name a screen reader can say
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const ENTRYPOINTS = fileURLToPath(new URL("../../entrypoints", import.meta.url));
const VS_CODE_WEBVIEWS = fileURLToPath(new URL("../../../vscode/webview", import.meta.url));
/** The components whose use needs a name: the framework's controls, and the app's own wrappers of them. */
const JETBRAINS_CONTROLS = new Set([
  "Button",
  "IconButton",
  "PopupButton",
  "TextField",
  "TextArea",
  "CheckBox",
  "ComboBox",
  "Slider",
  "List",
  "NumberField",
  "SearchField",
  "Tree",
  "Table",
  "Link",
  "WebView"
]);
/** The controls of the VS Code webviews, from `vscode-svelte/components`. */
const VS_CODE_CONTROLS = new Set([
  "Button",
  "IconButton",
  "Checkbox",
  "Link",
  "MenuItem",
  "Menu",
  "Select",
  "TextField"
]);
/** The props that give a control a name; a control with text inside it is named by that text too. */
const JETBRAINS_NAMING_PROPS = ["label", "tooltip", "placeholder", "name"];
const VS_CODE_NAMING_PROPS = ["label", "aria-label"];

function endOfTag({ source, start }: { source: string; start: number }) {
  let depth = 0;
  let quote = "";
  for (let index = start; index < source.length; index += 1) {
    const char = source.charAt(index);
    const isArrow = source.charAt(index - 1) === "=";
    if (quote) {
      quote = char === quote ? "" : quote;
    } else if (char === '"' || char === "'" || char === "`") {
      quote = char;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
    } else if (char === ">" && depth === 0 && !isArrow) {
      return index;
    }
  }
  return source.length;
}

function hasNamingProp({ attributes, namingProps }: { attributes: string; namingProps: readonly string[] }) {
  return namingProps.some(name => new RegExp(`(^|\\s)(${name}=|\\{${name}\\})`, "u").test(attributes));
}

/** Every use of a control in `source` that carries neither a naming prop nor text of its own. */
export function findUnnamedUsages({
  source,
  controls,
  namingProps
}: {
  source: string;
  controls: ReadonlySet<string>;
  namingProps: readonly string[];
}) {
  const unnamed: {
    component: string;
    line: number;
  }[] = [];
  // A type argument such as `$state<WebView>()` is not a use, so the script block is blanked, its lines kept
  const markup = source.replace(/<script[\s\S]*?<\/script>/gu, script => script.replaceAll(/[^\n]/gu, " "));
  for (const match of markup.matchAll(/<([A-Z]\w*)\b/gu)) {
    const component = match[1] ?? "";
    if (!controls.has(component)) {
      continue;
    }

    const start = match.index + match[0].length;
    const end = endOfTag({
      source: markup,
      start
    });
    const attributes = markup.slice(start, end);
    const closing = markup.indexOf(`</${component}>`, end);
    const hasContent =
      !attributes.trimEnd().endsWith("/") && closing >= 0 && markup.slice(end + 1, closing).trim() !== "";
    const isNamed =
      hasContent ||
      hasNamingProp({
        attributes,
        namingProps
      });
    if (!isNamed) {
      unnamed.push({
        component,
        line: markup.slice(0, match.index).split("\n").length
      });
    }
  }
  return unnamed;
}

function svelteFiles(folder: string) {
  return readdirSync(folder, {
    recursive: true,
    encoding: "utf8"
  })
    .filter(file => file.endsWith(".svelte"))
    .map(file => join(folder, file));
}

const HOSTS = [
  {
    name: "the plugin's screens",
    folder: ENTRYPOINTS,
    controls: JETBRAINS_CONTROLS,
    namingProps: JETBRAINS_NAMING_PROPS
  },
  {
    name: "the VS Code webviews",
    folder: VS_CODE_WEBVIEWS,
    controls: VS_CODE_CONTROLS,
    namingProps: VS_CODE_NAMING_PROPS
  }
];

describe.each(HOSTS)("the controls of $name", ({ folder, controls, namingProps }) => {
  it("each have a label, a tooltip, a placeholder or text", () => {
    const found = svelteFiles(folder).flatMap(file =>
      findUnnamedUsages({
        source: readFileSync(file, "utf8"),
        controls,
        namingProps
      }).map(({ component, line }) => `${file}:${line} <${component}>`)
    );
    expect(found).toEqual([]);
  });
});

describe("the check", () => {
  it("finds a control with no name", () => {
    const source = [
      '<Button icon="AllIcons.Actions.Copy" onclick={() => run(a > b)} />',
      '<Button icon="AllIcons.Actions.Copy" label="Copy" onclick={run} />',
      "<Button>Send</Button>",
      "<TextField {placeholder} />",
      "<TextField />"
    ].join("\n");
    const found = findUnnamedUsages({
      source,
      controls: JETBRAINS_CONTROLS,
      namingProps: JETBRAINS_NAMING_PROPS
    });
    expect(found).toEqual([
      {
        component: "Button",
        line: 1
      },
      {
        component: "TextField",
        line: 5
      }
    ]);
  });
});
