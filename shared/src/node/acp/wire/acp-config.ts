import { readFileSync } from "node:fs";
import path from "node:path";

import type { AcpAgentName } from "@/shared/src/agent-contract.ts";
import { acpAgentName } from "@/shared/src/agent-contract.ts";
import { acpConfigSchema } from "@/shared/src/walkthrough/contracts/acp.ts";
import { validateJson, violationSummary } from "@/shared/src/walkthrough/model/schemas.ts";
import { SchemaResultKind } from "@/shared/src/walkthrough/model/schemas.ts";

/** One agent of `~/.jetbrains/acp.json`: how to start it. */
/** Node's error code for a path that does not exist. */
export const MISSING_FILE_CODE = "ENOENT";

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

/** Validates the file against `acp-config.schema.json`; a file that fails reads as no agents plus the reason. */
export function parseAcpConfig(text: string) {
  const checked = validateJson({
    name: "acp-config",
    json: text
  });
  if (checked.kind === SchemaResultKind.INVALID) {
    return {
      servers: [],
      problem: `acp.json is not valid: ${violationSummary({ errors: checked.errors })}`
    } satisfies AcpConfigRead;
  }

  const { agent_servers: entries } = acpConfigSchema.parse(JSON.parse(text));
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
    const isMissing = error instanceof Error && "code" in error && error.code === MISSING_FILE_CODE;
    if (isMissing) {
      return NO_SERVERS;
    }

    return {
      servers: [],
      problem: `acp.json could not be read: ${error instanceof Error ? error.message : String(error)}`
    } satisfies AcpConfigRead;
  }

  return parseAcpConfig(text);
}
