import { existsSync } from "node:fs";
import path from "node:path";

// Where a Chromium browser is installed, on each OS: the one that runs the Copilot page.
import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { appFolder } from "@/shared/src/node/files/app-folder.ts";

type Environment = Readonly<Record<string, string | undefined>>;

/** Edge first: on Windows it signs the page in with the account Windows uses. */
const WINDOWS_BROWSERS = [
  ["Microsoft", "Edge", "Application", "msedge.exe"],
  ["Google", "Chrome", "Application", "chrome.exe"],
  ["BraveSoftware", "Brave-Browser", "Application", "brave.exe"],
  ["Chromium", "Application", "chrome.exe"]
] as const;
const WINDOWS_ROOT_VARIABLES = ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"] as const;
const MAC_BROWSERS = ["Microsoft Edge", "Google Chrome", "Chromium", "Brave Browser"] as const;
const LINUX_BROWSERS = [
  "microsoft-edge",
  "microsoft-edge-stable",
  "google-chrome",
  "google-chrome-stable",
  "chromium",
  "chromium-browser",
  "brave-browser",
  "brave"
] as const;
/** Where a browser installed as a snap is started from. */
const SNAP_FOLDER = "/snap/bin";
/** Searched after PATH, which an IDE started from the desktop may have cut short. */
const LINUX_FOLDERS = ["/usr/bin", "/usr/local/bin", SNAP_FOLDER] as const;

export interface BrowserSearch {
  readonly platform: string;
  readonly environment: Environment;
  readonly home: string;
  readonly exists?: (file: string) => boolean;
}

function candidates({ platform, environment, home }: BrowserSearch) {
  if (platform === NodePlatform.WINDOWS) {
    const roots = WINDOWS_ROOT_VARIABLES.flatMap(name => environment[name] || []);
    return WINDOWS_BROWSERS.flatMap(parts => roots.map(root => path.win32.join(root, ...parts)));
  }

  if (platform === NodePlatform.MAC_OS) {
    const folders = ["/Applications", path.posix.join(home, "Applications")];
    return MAC_BROWSERS.flatMap(name =>
      folders.map(folder => path.posix.join(folder, `${name}.app`, "Contents", "MacOS", name))
    );
  }

  const onPath = environment["PATH"]?.split(path.posix.delimiter).filter(Boolean) ?? [];
  const folders = [...onPath, ...LINUX_FOLDERS];
  return LINUX_BROWSERS.flatMap(name => folders.map(folder => path.posix.join(folder, name)));
}

/** The first installed Chromium browser, or undefined when there is none. */
export function findCopilotBrowser(search: BrowserSearch) {
  return candidates(search).find(search.exists ?? existsSync);
}

/** Our folder in the one place of the home a snap may write to. */
function snapHome({ name, home }: { name: string; home: string }) {
  return path.posix.join(home, "snap", name, "common", "ide-code-walkthrough");
}

/**
 * Where a browser's profile and all else it reads of ours go. A browser installed as a snap, as Ubuntu's Chromium is, may
 * not enter the hidden folders of the home, and has one of its own there.
 */
export function browserFolder({ browser, home }: { browser: string | undefined; home: string }) {
  const isSnap = browser !== undefined && path.posix.dirname(browser) === SNAP_FOLDER;
  return isSnap
    ? snapHome({
        name: path.posix.basename(browser),
        home
      })
    : appFolder(home);
}

/** Every folder `browserFolder` can answer, for what an earlier browser left in one. */
export function everyBrowserFolder(home: string) {
  return [
    appFolder(home),
    ...LINUX_BROWSERS.map(name =>
      snapHome({
        name,
        home
      })
    )
  ];
}
