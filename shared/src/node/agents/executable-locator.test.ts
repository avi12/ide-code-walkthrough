import path from "node:path";

import { describe, expect, it } from "vitest";

import { extraDirectories, findExecutable, launchCommand, packageRoots, spawnPlan } from "./executable-locator.ts";

const win = path.win32;
const links = win.join("C:/Users/me/AppData/Local/Microsoft/WinGet/Links");
const npm = win.join("C:/Users/me/AppData/Roaming/npm");
const packages = win.join("C:/Users/me/AppData/Local/Microsoft/WinGet/Packages");
const copilotPackage = win.join(packages, "GitHub.Copilot_Microsoft.Winget.Source_8wekyb3d8bbwe");

function locate({ name, files }: { name: string; files: readonly string[] }) {
  return findExecutable({
    name,
    environment: {
      isWindows: true,
      directories: [links, npm],
      packageRoots: [packages]
    },
    probe: {
      isFile: file => files.includes(file),
      children: folder => (folder === packages ? [copilotPackage, win.join(packages, "Other.Tool")] : [])
    }
  });
}

describe("executable locator", () => {
  it("finds an exe on the path", () => {
    const claude = win.join(links, "claude.exe");
    expect(
      locate({
        name: "claude",
        files: [claude]
      })
    ).toBe(claude);
  });

  it("path order first, then exe before a cmd shim, and ps1 shims are found", () => {
    const exe = win.join(npm, "opencode.exe");
    const cmd = win.join(links, "opencode.cmd");
    expect(
      locate({
        name: "opencode",
        files: [cmd, exe]
      })
    ).toBe(cmd);
    const sameFolderExe = win.join(links, "opencode.exe");
    expect(
      locate({
        name: "opencode",
        files: [cmd, sameFolderExe]
      })
    ).toBe(sameFolderExe);
    expect(
      locate({
        name: "opencode",
        files: [cmd]
      })
    ).toBe(cmd);
    const ps1 = win.join(npm, "opencode.ps1");
    expect(
      locate({
        name: "opencode",
        files: [ps1]
      })
    ).toBe(ps1);
  });

  it("finds a winget package folder named after the tool", () => {
    const copilot = win.join(copilotPackage, "copilot.exe");
    expect(
      locate({
        name: "copilot",
        files: [copilot]
      })
    ).toBe(copilot);
  });

  it("bare names off windows, nothing when missing", () => {
    const bare = path.posix.join("/usr/local/bin", "codex");
    const found = findExecutable({
      name: "codex",
      environment: {
        isWindows: false,
        directories: ["/usr/local/bin"],
        packageRoots: []
      },
      probe: {
        isFile: file => file === bare,
        children: () => []
      }
    });
    expect(found).toBe(bare);
    expect(
      locate({
        name: "codex",
        files: [win.join(links, "codex")]
      })
    ).toBeUndefined();
    expect(
      locate({
        name: "opencode",
        files: []
      })
    ).toBeUndefined();
  });

  it("powershell shims launch through powershell", () => {
    const script = win.join(npm, "opencode.ps1");
    const command = launchCommand({
      executable: script,
      args: ["--x"]
    });
    expect(command.slice(0, 5)).toEqual(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File"]);
    expect(command.slice(-2)).toEqual([script, "--x"]);
    const exe = win.join(links, "claude.exe");
    expect(
      launchCommand({
        executable: exe,
        args: ["-p"]
      })
    ).toEqual([exe, "-p"]);
  });

  it("windows extra folders include winget links and npm", () => {
    const variables: Record<string, string> = {
      LOCALAPPDATA: "C:/L",
      APPDATA: "C:/R"
    };
    function lookup(name: string) {
      return variables[name];
    }
    const folders = extraDirectories({
      home: "C:/home",
      environmentVariable: lookup,
      isWindows: true
    });
    expect(folders).toContain(win.join("C:/L/Microsoft/WinGet/Links"));
    expect(folders).toContain(win.join("C:/R/npm"));
    expect(folders).toContain(win.join("C:/L/pnpm"));
    expect(folders).toContain(win.join("C:/home/.volta/bin"));
    expect(
      packageRoots({
        environmentVariable: lookup,
        isWindows: true
      })
    ).toEqual([win.join("C:/L/Microsoft/WinGet/Packages")]);
    expect(
      packageRoots({
        environmentVariable: lookup,
        isWindows: false
      })
    ).toEqual([]);
  });

  it("posix extra folders include homebrew and the home bin folders", () => {
    const folders = extraDirectories({
      home: "/home/me",
      environmentVariable: () => undefined,
      isWindows: false
    });
    expect(folders).toEqual(expect.arrayContaining(["/opt/homebrew/bin", "/home/me/.local/bin"]));
  });

  it("cmd shims start through cmd.exe, other files directly", () => {
    const shim = win.join(npm, "claude.cmd");
    expect(
      spawnPlan({
        executable: shim,
        args: ["-p", "Read,Grep"],
        isWindows: true
      })
    ).toEqual({
      command: "cmd.exe",
      args: ["/d", "/s", "/c", `"${shim} -p Read,Grep"`],
      isVerbatim: true
    });
    expect(
      spawnPlan({
        executable: "/bin/claude",
        args: ["-p"],
        isWindows: false
      })
    ).toEqual({
      command: "/bin/claude",
      args: ["-p"],
      isVerbatim: false
    });
    expect(
      spawnPlan({
        executable: shim,
        args: ["a%PATH%"],
        isWindows: true
      })
    ).toHaveProperty("error");
  });
});
