// What each store says about the product: the parts of the root README between `store:start` and `store:end`, so the
// text is written once and reads the same on GitHub, on the VS Code Marketplace and on the JetBrains Marketplace.
import { parse } from "marked";

const STORE_PART = /<!-- store:start -->\s*(?<part>[\s\S]*?)\s*<!-- store:end -->/g;
const REPOSITORY = "https://github.com/avi12/ide-code-walkthrough";
/** Every release with its notes. */
export const RELEASES_PAGE = `${REPOSITORY}/releases`;
const LINKS = [
  `[What's new](${RELEASES_PAGE})`,
  `[Report a problem](${REPOSITORY}/issues)`,
  `[Source code](${REPOSITORY})`
].join(" · ");
const GENERATED_NOTE = "<!-- Made from the root README.md by `bun run listing:pages`: edit that one -->";

/** The store's parts of the README, one after the other, with the links every store page ends with. */
function storeText(readme: string) {
  const parts = [...readme.matchAll(STORE_PART)].flatMap(({ groups }) => groups?.["part"] ?? []);
  if (parts.length === 0) {
    throw new Error("README.md has no part between <!-- store:start --> and <!-- store:end -->");
  }

  return [...parts, LINKS].join("\n\n");
}

/**
 * Markdown as the HTML the JetBrains Marketplace and the IDE's plugin list show.
 *
 * @param markdown - The text.
 * @returns The HTML.
 * @example
 *   storeHtml("- **New**"); // "<ul>\n<li><strong>New</strong></li>\n</ul>\n"
 */
export function storeHtml(markdown: string) {
  return parse(markdown, { async: false });
}

/**
 * The VS Code extension's README, which its Marketplace page and the Extensions view show.
 *
 * @param readme - The root README.
 * @returns The Markdown of `vscode/README.md`.
 * @example
 *   writeFileSync("vscode/README.md", vscodeReadme(readme));
 */
export function vscodeReadme(readme: string) {
  return `# Code Walkthrough\n\n${GENERATED_NOTE}\n\n${storeText(readme)}\n`;
}

/**
 * The JetBrains plugin's description, which its Marketplace page and the IDE's plugin list show under the name.
 *
 * @param readme - The root README.
 * @returns The HTML of `<description>`.
 * @example
 *   writeFileSync("jetbrains/gen/description.html", jetbrainsDescription(readme));
 */
export function jetbrainsDescription(readme: string) {
  return storeHtml(storeText(readme));
}
