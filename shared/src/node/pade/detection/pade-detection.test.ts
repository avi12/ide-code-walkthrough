import { describe, expect, it } from "vitest";

import { ago, HOUR, now } from "@/shared/src/node/pade/pade-test-support.ts";

import { detectPadeSession } from "./detection.ts";
import type { PadeFileSystem, PadeProcessView } from "./ports.ts";
import { hasPadeAncestor, isPadeAlive, parseCsvTable, parsePsTable } from "./processes.ts";

describe("processes", () => {
  const csv = [
    '"ProcessId","ParentProcessId","Name"',
    '"4","0","System"',
    '"10","4","pade.exe"',
    '"20","10","cmd.exe"',
    '"30","20","Code.exe"'
  ].join("\r\n");

  it("a PADE executable is found among the ancestors", () => {
    const table = parseCsvTable(csv);

    expect(
      hasPadeAncestor({
        table,
        pid: 30
      })
    ).toBe(true);
    expect(
      hasPadeAncestor({
        table,
        pid: 10
      })
    ).toBe(false);
    expect(
      isPadeAlive({
        table,
        pid: 10
      })
    ).toBe(true);
    expect(
      isPadeAlive({
        table,
        pid: 20
      })
    ).toBe(false);
    expect(
      isPadeAlive({
        table,
        pid: 99
      })
    ).toBe(false);
  });

  it("ps output parses", () => {
    const table = parsePsTable("  1     0 init\n 50     1 /opt/pade/pade\n");

    expect(
      isPadeAlive({
        table,
        pid: 50
      })
    ).toBe(true);
  });
});

describe("detector", () => {
  const files = new Map<string, string>();
  const fakeFiles: PadeFileSystem = {
    join: (...parts) => parts.join("/"),
    jsonFiles: directory =>
      Promise.resolve([...files.keys()].filter(path => path.startsWith(`${directory}/`) && path.endsWith(".json"))),
    readSmall: file => Promise.resolve(files.get(file)),
    firstLine: file => Promise.resolve(files.get(file)?.split("\n")[0]),
    modifiedAt: () => Promise.resolve(ago(HOUR))
  };
  function processes(isAlive: boolean) {
    return {
      isPadeAlive: () => isAlive,
      hasPadeAncestor: () => isAlive
    } satisfies PadeProcessView;
  }
  function detect({ isAlive, projectRoot }: { isAlive: boolean; projectRoot: string }) {
    return detectPadeSession({
      ports: {
        files: fakeFiles,
        processes: processes(isAlive),
        environment: {
          variables: {
            LOCALAPPDATA: "L:/data"
          },
          home: "H:/home",
          isWindows: true,
          now: () => now
        }
      },
      projectRoot
    });
  }

  it("a live discovery file for the project is a bridge link, other projects are ignored", async () => {
    files.set(
      "L:/data/pade/ide-bridge/a.json",
      JSON.stringify({
        protocolVersion: 1,
        projectRoot: "C:\\Work\\App",
        endpoint: "\\\\.\\pipe\\pade-ide-bridge-abc123",
        token: "t",
        processId: 7,
        session: {
          id: "pane-1",
          agent: "claude"
        },
        updatedAt: now
      })
    );

    const link = await detect({
      isAlive: true,
      projectRoot: "c:/work/app"
    });
    const other = await detect({
      isAlive: true,
      projectRoot: "c:/work/elsewhere"
    });

    expect(link?.kind === "bridge" && link.padeSessionId).toBe("pane-1");
    expect(other).toBeUndefined();
  });
});
