import { readFileSync } from "node:fs";
import path from "node:path";

import type { AcpAgentName } from "@/shared/src/agent-contract.ts";
import { acpAgentName } from "@/shared/src/agent-contract.ts";
import { errorText } from "@/shared/src/text.ts";
import { acpConfigSchema } from "@/shared/src/walkthrough/contracts/acp.ts";
import { checkJson } from "@/shared/src/walkthrough/model/schemas.ts";

/** Whether reading failed because there is no such file. */
export function isMissingFile(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** One agent of `~/.jetbrains/acp.json`: how to start it. */
export interface AcpServer {
  readonly name: AcpAgentName;
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

export interface AcpConfigRead {
  readonly servers: readonly AcpServer[];
  /** Why the file could not be used; undefined when it is fine or simply absent. */
  readonly problem: string | undefined;
}

const NO_SERVERS: AcpConfigRead = {
  servers: [],
  problem: undefined
};

export function acpConfigPath(home: string) {
  return path.join(home, ".jetbrains", "acp.json");
}

/** Validates the file against its schema; a file that fails reads as no agents plus the reason. */
export function parseAcpConfig(text: string) {
  const checked = checkJson({
    schema: acpConfigSchema,
    json: text
  });
  if (!checked.ok) {
    return {
      servers: [],
      problem: `acp.json is not valid: ${checked.error}`
    } satisfies AcpConfigRead;
  }

  const { agent_servers: entries } = checked.value;
  const servers = Object.entries(entries).flatMap(([name, { command, args = [], env = {} }]) => {
    const agentName = acpAgentName(name);
    return agentName === undefined
      ? []
      : [
          {
            name: agentName,
            command,
            args,
            env
          } satisfies AcpServer
        ];
  });
  return {
    servers,
    problem: undefined
  } satisfies AcpConfigRead;
}

/** Standalone Air keeps an `acp.json` of its own on Windows. */
export function airAcpConfigPath(roaming: string) {
  return path.join(roaming, "JetBrains", "Air", "acp.json");
}

/** Reads the file; a missing one is not a problem, there are just no agents. */
export function readAcpConfig(file: string) {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      return NO_SERVERS;
    }

    return {
      servers: [],
      problem: `acp.json could not be read: ${errorText(error)}`
    } satisfies AcpConfigRead;
  }

  return parseAcpConfig(text);
}
