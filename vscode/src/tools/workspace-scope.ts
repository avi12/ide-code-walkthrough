import { posix } from "node:path";

export type ScopeResolution =
  | {
      readonly kind: "inside";
      readonly relativePath: string;
      readonly absolutePath: string;
    }
  | {
      readonly kind: "outside";
      readonly reason: string;
    };

const WINDOWS_DRIVE = /^[A-Za-z]:/;

/** Forward-slash path of `relative` under `root`; refuses absolute paths and any `..` that leaves the root. */
export function resolveInside({ root, relative }: { root: string; relative: string }) {
  const slashed = relative.trim().replaceAll("\\", "/");
  const isAbsolute = slashed.startsWith("/") || WINDOWS_DRIVE.test(slashed);
  if (isAbsolute) {
    return {
      kind: "outside",
      reason: `${relative} is not relative to the project`
    } satisfies ScopeResolution;
  }

  const normalized = posix.normalize(slashed === "" ? "." : slashed);
  const isEscaping = normalized === ".." || normalized.startsWith("../");
  if (isEscaping) {
    return {
      kind: "outside",
      reason: `${relative} is outside the project`
    } satisfies ScopeResolution;
  }

  const relativePath = normalized === "." ? "" : normalized;
  const rootSlashed = root.replaceAll("\\", "/").replace(/\/+$/, "");
  return {
    kind: "inside",
    relativePath,
    absolutePath: relativePath === "" ? rootSlashed : `${rootSlashed}/${relativePath}`
  } satisfies ScopeResolution;
}
