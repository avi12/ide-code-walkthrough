export const LauncherKind = {
  NPX: "npx",
  UVX: "uvx"
} as const;
export type LauncherKind = (typeof LauncherKind)[keyof typeof LauncherKind];

/** How each kind of registry package is run: the command, and what goes before the package. */
export const PACKAGE_LAUNCHERS = [
  {
    kind: LauncherKind.NPX,
    command: "npx",
    leading: ["-y"],
    versionSeparator: "@"
  },
  {
    kind: LauncherKind.UVX,
    command: "uvx",
    leading: [],
    versionSeparator: "=="
  }
] as const;
