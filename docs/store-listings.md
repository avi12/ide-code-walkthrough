# Store listings

What the VS Code Marketplace, Open VSX and the JetBrains Marketplace show about Code Walkthrough. Each text has one source; `shared/scripts/listing.ts` makes the rest from it.

| On the store page  | Source                                                                               | VS Code                              | JetBrains                                             |
| ------------------ | ------------------------------------------------------------------------------------ | ------------------------------------ | ----------------------------------------------------- |
| Description        | the parts of the root `README.md` between `store:start` and `store:end`              | `vscode/README.md`                   | `jetbrains/gen/description.html`                      |
| What's new         | the notes of the GitHub releases; the next version's are in the draft release `next` | `vscode/CHANGELOG.md`, every release | `jetbrains/gen/change-notes.html`, the newest release |
| Icon               | `jetbrains/icons/store/pluginIcon.svg`                                               | `vscode/assets/icon.png`             | the SVG itself                                        |
| Search result line | `manifest_description` in the message catalog                                        | `vscode/package.nls.json`            | not shown                                             |

- After editing a store part of the README, run `bun run listing:pages`: `vscode/README.md` is committed, and a test fails when it is behind
- The other made files are not committed: `package` writes them. It reads the releases with `gh`; without it the package says nothing about what is new, except in the release workflow, which stops
- Links in a store part are full `https://` addresses, and its first paragraph is a summary of at most 170 characters: JetBrains asks for both
- After changing the icon, export the SVG again as a 256 px PNG: VS Code takes no SVG
- Screenshots of the JetBrains page are uploaded on the Marketplace itself (Media). In a store part of the README an image needs an `https://` address and cannot be an SVG
- The stores take no extension that asks for a proposed VS Code API, so the release workflow leaves `enabledApiProposals` out of what it submits. A step then shows in VS Code's own comment box
