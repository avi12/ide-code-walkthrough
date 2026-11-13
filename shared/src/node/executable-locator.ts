import path from "node:path";

export type PathFlavor = path.PlatformPath;

export const pathFlavor = (isWindows: boolean): PathFlavor => (isWindows ? path.win32 : path.posix);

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

export const WINDOWS_EXTENSIONS = [".exe", ".cmd", ".bat", ".ps1"] as const;

const fileNames = (name: string, isWindows: boolean): readonly string[] =>
  isWindows ? WINDOWS_EXTENSIONS.map(extension => name + extension) : [name];

/** Finds an executable by name, Windows shims (.exe, .cmd, .bat, .ps1) included. */
export const findExecutable = (name: string, environment: SearchEnvironment, probe: FileProbe): string | undefined => {
  const flavor = pathFlavor(environment.isWindows);
  const candidates = fileNames(name, environment.isWindows);
  const lowered = name.toLowerCase();
  const packageDirectories = environment.packageRoots.flatMap(root =>
    probe.children(root).filter(child => flavor.basename(child).toLowerCase().includes(lowered))
  );
  for (const directory of [...environment.directories, ...packageDirectories]) {
    for (const candidate of candidates) {
      const file = flavor.join(directory, candidate);
      if (probe.isFile(file)) {
        return file;
      }
    }
  }
  return undefined;
};

/** The command line that starts `executable`: PowerShell shims go through `powershell -File`. */
export const launchCommand = (executable: string, args: readonly string[]): readonly string[] => {
  const isPowerShellScript = executable.toLowerCase().endsWith(".ps1");
  const launcher = isPowerShellScript
    ? ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", executable]
    : [executable];
  return [...launcher, ...args];
};

/** Folders CLIs install into that a GUI-launched IDE often lacks on PATH. */
export const extraDirectories = (
  home: string,
  environmentVariable: (name: string) => string | undefined,
  isWindows: boolean
): readonly string[] => {
  const flavor = pathFlavor(isWindows);
  const under = (base: string | undefined, child: string): readonly string[] =>
    base === undefined ? [] : [flavor.join(base, child)];
  const common = [
    flavor.join(home, ".local/bin"),
    flavor.join(home, ".opencode/bin"),
    flavor.join(home, ".bun/bin"),
    flavor.join(home, ".volta/bin")
  ];
  if (!isWindows) {
    return [...common, "/opt/homebrew/bin", "/usr/local/bin", flavor.join(home, ".npm-global/bin")];
  }

  const localAppData = environmentVariable("LOCALAPPDATA");
  const appData = environmentVariable("APPDATA");
  return [
    ...common,
    flavor.join(home, "scoop/shims"),
    ...under(localAppData, "Microsoft/WinGet/Links"),
    ...under(appData, "npm"),
    ...under(localAppData, "pnpm"),
    ...under(localAppData, "Programs/opencode")
  ];
};

export const packageRoots = (
  environmentVariable: (name: string) => string | undefined,
  isWindows: boolean
): readonly string[] => {
  const localAppData = environmentVariable("LOCALAPPDATA");
  if (!isWindows || localAppData === undefined) {
    return [];
  }

  return [path.win32.join(localAppData, "Microsoft/WinGet/Packages")];
};

export interface LaunchPlan {
  readonly command: string;
  readonly args: readonly string[];
  /** Windows `.cmd`/`.bat` shims only start through `cmd.exe`, whose command line Node must not re-quote. */
  readonly isVerbatim: boolean;
}

const CMD_UNSAFE = /["%\r\n]/;

const quoteForCmd = (value: string): string => (/[\s&|<>^()]/.test(value) ? `"${value}"` : value);

/** What to hand to `spawn`, or the reason the arguments cannot be passed safely. */
export const spawnPlan = (
  executable: string,
  args: readonly string[],
  isWindows: boolean
): LaunchPlan | { readonly error: string } => {
  const isShim = isWindows && /\.(cmd|bat)$/i.test(executable);
  if (!isShim) {
    const [command = executable, ...rest] = launchCommand(executable, args);
    return {
      command,
      args: rest,
      isVerbatim: false
    };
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
  };
};
