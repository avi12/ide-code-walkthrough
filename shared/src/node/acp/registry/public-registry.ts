// The registry behind IntelliJ's "Install From ACP Registry".
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { HttpMethod, HttpOutcomeKind, HttpStatus, send } from "@/shared/src/agent/api/transports/http.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";

import { isRegistryAgent, isRegistryFile } from "./registry-schema.ts";
import type { RegistryAgent } from "./registry-schema.ts";

export const ACP_REGISTRY_URL = "https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json";

const CACHE_LIFETIME_MS = 3_600_000;
const FETCH_TIMEOUT_MS = 15_000;

/** The agents of a registry file, by name; an entry that does not fit the format is left out. */
export function parsePublicRegistry(text: string) {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return [] satisfies RegistryAgent[];
  }

  const agents: RegistryAgent[] = isRegistryFile(root) ? root.agents.filter(isRegistryAgent) : [];
  return agents.toSorted((first, second) => first.name.localeCompare(second.name));
}

async function cached(file: string) {
  try {
    const [text, { mtimeMs }] = await Promise.all([readFile(file, "utf8"), stat(file)]);
    return {
      agents: parsePublicRegistry(text),
      age: Date.now() - mtimeMs
    };
  } catch {
    return undefined;
  }
}

async function download() {
  const outcome = await send({
    url: ACP_REGISTRY_URL,
    method: HttpMethod.GET,
    headers: {},
    timeoutMs: FETCH_TIMEOUT_MS,
    retry: RETRY_POLICIES.request
  });
  if (outcome.kind !== HttpOutcomeKind.RESPONSE) {
    throw new Error(translate("error_unreachable", new URL(ACP_REGISTRY_URL).host));
  }

  if (outcome.status !== HttpStatus.OK) {
    throw new Error(`${ACP_REGISTRY_URL} answered ${outcome.status}`);
  }

  return outcome.body;
}

/** The registry's agents: the kept copy while it is young, else a new one, else the old one when offline. */
export async function readPublicRegistry({ cacheFile }: { cacheFile: string }) {
  const kept = await cached(cacheFile);
  const isFresh = kept !== undefined && kept.agents.length > 0 && kept.age < CACHE_LIFETIME_MS;
  if (isFresh) {
    return kept.agents;
  }

  try {
    const text = await download();
    const agents = parsePublicRegistry(text);
    if (agents.length === 0) {
      throw new Error(`${ACP_REGISTRY_URL} lists no agent`);
    }

    await mkdir(path.dirname(cacheFile), { recursive: true });
    await writeFile(cacheFile, text);
    return agents;
  } catch (error) {
    if (kept !== undefined && kept.agents.length > 0) {
      return kept.agents;
    }

    throw error;
  }
}
