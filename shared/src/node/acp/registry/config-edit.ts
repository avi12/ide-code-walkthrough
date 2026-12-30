import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import type { AcpAgentName } from "@/shared/src/agent-contract.ts";
import { createGuard } from "@/shared/src/guard.ts";
import type { AcpServer } from "@/shared/src/node/acp/wire/acp-config.ts";
// Changes `~/.jetbrains/acp.json` in place: every key this extension does not know stays as it was.
import { isNotFound } from "@/shared/src/system-error.ts";

const isConfig = createGuard(z.looseObject({ agent_servers: z.record(z.string(), z.unknown()).optional() }));
const INDENT = 4;

async function readRoot(file: string) {
  const text = await readFile(file, "utf8").catch((error: unknown) => {
    if (isNotFound(error)) {
      return "{}";
    }

    throw error;
  });
  const root: unknown = JSON.parse(text);
  if (!isConfig(root)) {
    throw new Error(`${file} is not an agent config; fix it by hand`);
  }

  return root;
}

/** Writes the file with what `change` makes of its agents. */
async function changeServers({
  file,
  change
}: {
  file: string;
  change: (servers: Readonly<Record<string, unknown>>) => Readonly<Record<string, unknown>>;
}) {
  const root = await readRoot(file);
  await mkdir(path.dirname(file), { recursive: true });
  const changed = {
    ...root,
    agent_servers: change(root.agent_servers ?? {})
  };
  await writeFile(file, `${JSON.stringify(changed, null, INDENT)}\n`);
}

export async function writeAcpServer({ file, server }: { file: string; server: AcpServer }) {
  const { name, command, args, env } = server;
  await changeServers({
    file,
    change: servers => ({
      ...servers,
      [name]: {
        command,
        args,
        env
      }
    })
  });
}

export async function removeAcpServer({ file, name }: { file: string; name: AcpAgentName }) {
  await changeServers({
    file,
    change: servers => Object.fromEntries(Object.entries(servers).filter(([other]) => other !== name))
  });
}

/** Makes the file, with no agent in it, so that there is something to open. */
export async function ensureAcpConfig(file: string) {
  try {
    await readFile(file);
  } catch {
    await changeServers({
      file,
      change: servers => servers
    });
  }
}
