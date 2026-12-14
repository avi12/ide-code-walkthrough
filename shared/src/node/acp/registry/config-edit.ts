import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import type { AcpAgentName } from "@/shared/src/agent-contract.ts";
import { createGuard } from "@/shared/src/guard.ts";
// Changes `~/.jetbrains/acp.json` in place: every key this extension does not know stays as it was.
import { MISSING_FILE_CODE } from "@/shared/src/node/acp/wire/acp-config.ts";
import type { AcpServer } from "@/shared/src/node/acp/wire/acp-config.ts";

const isConfig = createGuard(z.looseObject({ agent_servers: z.record(z.string(), z.unknown()).optional() }));
const INDENT = 4;

async function readRoot(file: string) {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    const isMissing = error instanceof Error && "code" in error && error.code === MISSING_FILE_CODE;
    if (isMissing) {
      return {};
    }

    throw error;
  }

  const root: unknown = JSON.parse(text);
  if (!isConfig(root)) {
    throw new Error(`${file} is not an agent config; fix it by hand`);
  }

  return root;
}

async function writeServers({ file, servers }: { file: string; servers: Record<string, unknown> }) {
  const root = await readRoot(file);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(
    file,
    `${JSON.stringify(
      {
        ...root,
        agent_servers: servers
      },
      null,
      INDENT
    )}\n`
  );
}

async function serversIn(file: string) {
  const root = await readRoot(file);
  return "agent_servers" in root ? { ...root.agent_servers } : {};
}

export async function writeAcpServer({ file, server }: { file: string; server: AcpServer }) {
  const { name, command, args, env } = server;
  const servers = await serversIn(file);
  await writeServers({
    file,
    servers: {
      ...servers,
      [name]: {
        command,
        args,
        env
      }
    }
  });
}

export async function removeAcpServer({ file, name }: { file: string; name: AcpAgentName }) {
  const others = Object.entries(await serversIn(file)).filter(([other]) => other !== name);
  await writeServers({
    file,
    servers: Object.fromEntries(others)
  });
}

/** Makes the file, with no agent in it, so that there is something to open. */
export async function ensureAcpConfig(file: string) {
  try {
    await readFile(file);
  } catch {
    await writeServers({
      file,
      servers: {}
    });
  }
}
