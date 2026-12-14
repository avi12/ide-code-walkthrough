// Writes `package.nls.json` and one `package.nls.<locale>.json` per locale from the shared catalog, which is the only
// place the manifest's wording lives: `bun scripts/generate-nls.ts` after editing a `manifest_` key.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { MANIFEST_LOCALES, manifestBundle, manifestBundleFile } from "@ide-code-walkthrough/shared/i18n";

for (const locale of MANIFEST_LOCALES) {
  const target = fileURLToPath(new URL(`../${manifestBundleFile(locale)}`, import.meta.url));
  writeFileSync(target, `${JSON.stringify(manifestBundle(locale), null, 2)}\n`);
}
