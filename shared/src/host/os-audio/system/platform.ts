/** The `process.platform` values told apart. */
export const NodePlatform = {
  WINDOWS: "win32",
  MAC_OS: "darwin"
} as const;

/** Whether this machine runs Windows. */
export const IS_WINDOWS = process.platform === NodePlatform.WINDOWS;

/** The operating systems the host's own audio runs on; each has its own tools. */
export const OsPlatform = {
  WINDOWS: "windows",
  MACOS: "macos",
  LINUX: "linux"
} as const;

export type OsPlatform = (typeof OsPlatform)[keyof typeof OsPlatform];

/** Maps Node's `process.platform`; every Unix that is not macOS is treated as Linux. */
export function osPlatformOf(nodePlatform: string) {
  if (nodePlatform === NodePlatform.WINDOWS) {
    return OsPlatform.WINDOWS;
  }

  return nodePlatform === NodePlatform.MAC_OS ? OsPlatform.MACOS : OsPlatform.LINUX;
}
