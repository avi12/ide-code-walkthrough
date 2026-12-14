import { brand } from "@/shared/src/index.ts";
import type { ReliedPath } from "@/shared/src/index.ts";

import type { AbsolutePath } from "./reliance-ports.ts";

const ABSOLUTE = /^([A-Za-z]:)?\//;
const DRIVE = /^[A-Za-z]:/;
const TRAILING_SLASHES = /\/+$/;

function slashed(path: string) {
  return path.replaceAll("\\", "/");
}

/** Maps between the absolute paths the editor reports and the project-relative ones a walkthrough stores. */
export function createLocator(root: string | undefined) {
  const base = root === undefined ? undefined : slashed(root).replace(TRAILING_SLASHES, "");
  const prefix = base === undefined ? undefined : `${base}/`;
  const isDrive = base !== undefined && DRIVE.test(base);
  return {
    absolute(path: string) {
      const text = slashed(path);
      const isAsIs = ABSOLUTE.test(text) || prefix === undefined;
      return brand<AbsolutePath>(isAsIs ? text : `${prefix}${text}`);
    },
    relied(file: AbsolutePath) {
      const isInside =
        prefix !== undefined &&
        (isDrive ? file.toLowerCase().startsWith(prefix.toLowerCase()) : file.startsWith(prefix));
      return brand<ReliedPath>(isInside ? file.slice(prefix.length) : file);
    }
  };
}

export type Locator = ReturnType<typeof createLocator>;
