import { describe, expect, it, vi } from "vitest";

import { createSystemPath } from "./system-path.ts";

const MACHINE = String.raw`HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\Session Manager\Environment`;
const USER = String.raw`HKEY_CURRENT_USER\Environment`;

function printed(...lines: readonly string[]) {
  return ["", ...lines, ""].join("\r\n");
}

const PATHS = printed(
  MACHINE,
  String.raw`    Path    REG_EXPAND_SZ    %SystemRoot%\system32;C:\Program Files\nodejs\ `,
  "",
  USER,
  String.raw`    PATH    REG_SZ    C:\Users\דנה\bin;%NOBODY%\bin;%NVM_HOME%;%nvm_symlink%;`
);

const ADDED = printed(
  MACHINE,
  String.raw`    NVM_HOME    REG_SZ    C:\nvm`,
  "",
  USER,
  String.raw`    NVM_SYMLINK    REG_EXPAND_SZ    %SystemDrive%\nodejs`
);

const KNOWN = new Map([
  ["SystemRoot", String.raw`C:\Windows`],
  ["SystemDrive", "C:"]
]);

/** The PATH of a registry that gives these answers, one after the other, and then fails. */
function systemPath(...answers: readonly string[]) {
  const left = [...answers];
  const query = vi.fn((_names: readonly string[]) => {
    const answer = left.shift();
    return answer === undefined ? Promise.reject(new Error("no reg.exe")) : Promise.resolve(answer);
  });
  return {
    query,
    ...createSystemPath({
      query,
      variable: name => KNOWN.get(name)
    })
  };
}

describe("system path", () => {
  it("reads the machine's folders and then the user's, with the variables filled in, new ones too", async () => {
    const { query, folders, read } = systemPath(PATHS, ADDED);
    expect(folders()).toEqual([]);

    await read();

    expect(folders()).toEqual([
      String.raw`C:\Windows\system32`,
      `${String.raw`C:\Program Files\nodejs`}\\`,
      String.raw`C:\Users\דנה\bin`,
      String.raw`C:\nvm`,
      String.raw`C:\nodejs`
    ]);
    expect(query.mock.calls).toEqual([[["Path"]], [["NOBODY", "NVM_HOME", "nvm_symlink"]]]);
  });

  it("asks once when it knows every variable", async () => {
    const { query, folders, read } = systemPath(printed(USER, String.raw`    Path    REG_SZ    C:\Tools`));

    await read();

    expect(folders()).toEqual([String.raw`C:\Tools`]);
    expect(query).toHaveBeenCalledOnce();
  });

  it("has what was last read, also after a read that failed", async () => {
    const { folders, read } = systemPath(PATHS, ADDED);

    await read();
    await read();

    expect(folders()).toContain(String.raw`C:\Users\דנה\bin`);
  });
});
