import { existsSync, readFileSync } from "node:fs";

const DESCRIPTION = new URL("../gen/description.html", import.meta.url);
const CHANGE_NOTES = new URL("../gen/change-notes.html", import.meta.url);

/**
 * What the JetBrains Marketplace and the IDE's plugin list show, as `shared/scripts/listing.ts` wrote it. Node loads the
 * plugin's config by itself, without the aliases that lead to the shared sources, so it reads files.
 */
export function readListing() {
  if (!existsSync(DESCRIPTION)) {
    throw new Error("The plugin's description is not made yet: run `bun run listing:pages` in the repository root");
  }

  return {
    description: readFileSync(DESCRIPTION, "utf8"),
    // Made when the plugin is packaged, from the GitHub releases: a dev build may have none
    changeNotes: existsSync(CHANGE_NOTES) ? readFileSync(CHANGE_NOTES, "utf8") : undefined
  };
}
