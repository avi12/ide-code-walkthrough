import path from "node:path";

function pathFlavor(isWindows: boolean) {
  return isWindows ? path.win32 : path.posix;
}

/** Where the search for CLIs looks, captured once so the lookup itself is pure. */
export interface SearchEnvironment {
  readonly isWindows: boolean;
  /** PATH entries first, then the usual install folders the IDE's PATH may lack. */
  readonly directories: readonly string[];
  /** Folders with one subfolder per package, such as WinGet's `Packages`. */
  readonly packageRoots: readonly string[];
}

export interface FileProbe {
  readonly isFile: (file: string) => boolean;
  readonly children: (folder: string) => readonly string[];
}

const WINDOWS_EXTENSIONS = [".exe", ".cmd", ".bat", ".ps1"] as const;

const PROGRAM_EXTENSION = /\.(?:exe|cmd|bat|ps1)$/i;

/** What a program is called without the extension its file has on Windows. */
export function commandName(file: string) {
  return file.replace(PROGRAM_EXTENSION, "");
}

/** The folders a PATH value names, in its order, without the quotes some have on Windows. */
export function pathFolders({ value, isWindows }: { value: string; isWindows: boolean }) {
  return value
    .split(pathFlavor(isWindows).delimiter)
    .map(entry => entry.trim().replace(/^"|"$/g, ""))
    .filter(entry => entry.length > 0);
}

/** Whether a package's folder is one of `program`'s: WinGet names it after the publisher and the program. */
export function isPackageOf({ folderName, program }: { folderName: string; program: string }) {
  return folderName.toLowerCase().includes(program.toLowerCase());
}

/** Finds an executable by name, Windows shims (.exe, .cmd, .bat, .ps1) included. */
export function findExecutable({
  name,
  environment,
  probe
}: {
  name: string;
  environment: SearchEnvironment;
  probe: FileProbe;
}) {
  const flavor = pathFlavor(environment.isWindows);
  const candidates = environment.isWindows ? WINDOWS_EXTENSIONS.map(extension => name + extension) : [name];
  const packageDirectories = environment.packageRoots.flatMap(root =>
    probe.children(root).filter(child =>
      isPackageOf({
        folderName: flavor.basename(child),
        program: name
      })
    )
  );
  return [...environment.directories, ...packageDirectories]
    .flatMap(directory => candidates.map(candidate => flavor.join(directory, candidate)))
    .find(file => probe.isFile(file));
}

/** Folders CLIs install into that a GUI-launched IDE often lacks on PATH. */
export function extraDirectories({
  home,
  environmentVariable,
  isWindows
}: {
  home: string;
  environmentVariable: (name: string) => string | undefined;
  isWindows: boolean;
}) {
  const flavor = pathFlavor(isWindows);
  const common = [
    flavor.join(home, ".local/bin"),
    flavor.join(home, ".opencode/bin"),
    flavor.join(home, ".bun/bin"),
    flavor.join(home, ".volta/bin")
  ];
  if (!isWindows) {
    return [
      ...common,
      "/opt/homebrew/bin",
      "/usr/local/bin",
      flavor.join(home, ".npm-global/bin")
    ] satisfies readonly string[];
  }

  const localAppData = environmentVariable("LOCALAPPDATA");
  const appData = environmentVariable("APPDATA");
  const inAppData = [
    [localAppData, "Microsoft/WinGet/Links"],
    [appData, "npm"],
    [localAppData, "pnpm"],
    [localAppData, "Programs/opencode"]
  ] as const;
  return [
    ...common,
    flavor.join(home, "scoop/shims"),
    ...inAppData.flatMap(([base, child]) => (base === undefined ? [] : [flavor.join(base, child)]))
  ] satisfies readonly string[];
}

export function packageRoots({
  environmentVariable,
  isWindows
}: {
  environmentVariable: (name: string) => string | undefined;
  isWindows: boolean;
}) {
  const localAppData = isWindows ? environmentVariable("LOCALAPPDATA") : undefined;
  return localAppData === undefined ? [] : [path.win32.join(localAppData, "Microsoft/WinGet/Packages")];
}

interface LaunchPlan {
  readonly command: string;
  readonly args: readonly string[];
  /** Windows `.cmd`/`.bat` shims only start through `cmd.exe`, whose command line Node must not re-quote. */
  readonly isVerbatim: boolean;
}

const CMD_UNSAFE = /["%\r\n]/;

function quoteForCmd(value: string) {
  return /[\s&|<>^()]/.test(value) ? `"${value}"` : value;
}

/**
 * What to hand to `spawn`, or the reason the arguments cannot be passed safely. PowerShell shims go through
 * `powershell -File`.
 */
export function spawnPlan({
  executable,
  args,
  isWindows
}: {
  executable: string;
  args: readonly string[];
  isWindows: boolean;
}) {
  const isPowerShellScript = executable.toLowerCase().endsWith(".ps1");
  if (isPowerShellScript) {
    return {
      command: "powershell.exe",
      args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", executable, ...args],
      isVerbatim: false
    } satisfies LaunchPlan;
  }

  const isShim = isWindows && /\.(cmd|bat)$/i.test(executable);
  if (!isShim) {
    return {
      command: executable,
      args,
      isVerbatim: false
    } satisfies LaunchPlan;
  }

  const unsafe = [executable, ...args].find(part => CMD_UNSAFE.test(part));
  if (unsafe !== undefined) {
    return { error: `Cannot pass ${JSON.stringify(unsafe)} to a .cmd shim safely` };
  }

  const line = [executable, ...args].map(quoteForCmd).join(" ");
  return {
    command: "cmd.exe",
    args: ["/d", "/s", "/c", `"${line}"`],
    isVerbatim: true
  } satisfies LaunchPlan;
}
