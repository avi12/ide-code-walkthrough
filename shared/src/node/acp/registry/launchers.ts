/** How each kind of registry package is run: the command, which also names the kind, and what goes before the package. */
export const PACKAGE_LAUNCHERS = [
  {
    command: "npx",
    leading: ["-y"],
    versionSeparator: "@"
  },
  {
    command: "uvx",
    leading: [],
    versionSeparator: "=="
  }
] as const;
