import path from "node:path";

export type PathFlavor = path.PlatformPath;

export function pathFlavor(isWindows: boolean) {
  return (isWindows ? path.win32 : path.posix) satisfies PathFlavor;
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

export const WINDOWS_EXTENSIONS = [".exe", ".cmd", ".bat", ".ps1"] as const;

const PROGRAM_EXTENSION = /\.(?:exe|cmd|bat|ps1)$/i;

/** What a program is called without the extension its file has on Windows. */
export function commandName(file: string) {
  return file.replace(PROGRAM_EXTENSION, "");
}

function fileNames({ name, isWindows }: { name: string; isWindows: boolean }) {
  return (isWindows ? WINDOWS_EXTENSIONS.map(extension => name + extension) : [name]) satisfies readonly string[];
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
  const candidates = fileNames({
    name,
    isWindows: environment.isWindows
  });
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
}

/** The command line that starts `executable`: PowerShell shims go through `powershell -File`. */
export function launchCommand({ executable, args }: { executable: string; args: readonly string[] }) {
  const isPowerShellScript = executable.toLowerCase().endsWith(".ps1");
  const launcher = isPowerShellScript
    ? ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", executable]
    : [executable];
  return [...launcher, ...args] satisfies readonly string[];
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
  function under({ base, child }: { base: string | undefined; child: string }) {
    return (base === undefined ? [] : [flavor.join(base, child)]) satisfies readonly string[];
  }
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
  return [
    ...common,
    flavor.join(home, "scoop/shims"),
    ...under({
      base: localAppData,
      child: "Microsoft/WinGet/Links"
    }),
    ...under({
      base: appData,
      child: "npm"
    }),
    ...under({
      base: localAppData,
      child: "pnpm"
    }),
    ...under({
      base: localAppData,
      child: "Programs/opencode"
    })
  ] satisfies readonly string[];
}

export function packageRoots({
  environmentVariable,
  isWindows
}: {
  environmentVariable: (name: string) => string | undefined;
  isWindows: boolean;
}) {
  const localAppData = environmentVariable("LOCALAPPDATA");
  if (!isWindows || localAppData === undefined) {
    return [] satisfies readonly string[];
  }

  return [path.win32.join(localAppData, "Microsoft/WinGet/Packages")] satisfies readonly string[];
}

export interface LaunchPlan {
  readonly command: string;
  readonly args: readonly string[];
  /** Windows `.cmd`/`.bat` shims only start through `cmd.exe`, whose command line Node must not re-quote. */
  readonly isVerbatim: boolean;
}

const CMD_UNSAFE = /["%\r\n]/;

function quoteForCmd(value: string) {
  return /[\s&|<>^()]/.test(value) ? `"${value}"` : value;
}

/** What to hand to `spawn`, or the reason the arguments cannot be passed safely. */
export function spawnPlan({
  executable,
  args,
  isWindows
}: {
  executable: string;
  args: readonly string[];
  isWindows: boolean;
}) {
  const isShim = isWindows && /\.(cmd|bat)$/i.test(executable);
  if (!isShim) {
    const [command = executable, ...rest] = launchCommand({
      executable,
      args
    });
    return {
      command,
      args: rest,
      isVerbatim: false
    } satisfies LaunchPlan | { readonly error: string };
  }

  const unsafe = [executable, ...args].find(part => CMD_UNSAFE.test(part));
  if (unsafe !== undefined) {
    return { error: `Cannot pass ${JSON.stringify(unsafe)} to a .cmd shim safely` } satisfies
      | LaunchPlan
      | { readonly error: string };
  }

  const line = [executable, ...args].map(quoteForCmd).join(" ");
  return {
    command: "cmd.exe",
    args: ["/d", "/s", "/c", `"${line}"`],
    isVerbatim: true
  } satisfies LaunchPlan | { readonly error: string };
}
