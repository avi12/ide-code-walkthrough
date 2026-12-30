import { readFileSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

import { acpAgentName } from "@/shared/src/agent-contract.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { PACKAGE_LAUNCHERS } from "@/shared/src/node/acp/registry/launchers.ts";
import type { AcpServer } from "@/shared/src/node/acp/wire/acp-config.ts";
import {
  lenientList,
  optionalJsonObjectSchema,
  stringRecordSchema
} from "@/shared/src/node/stream-parsers/json-lines.ts";
import { acpInstalledSchema, acpPackageSchema, acpRegistrySchema } from "@/shared/src/walkthrough/contracts/acp.ts";
import { jsonObjectSchema } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

/** Read leniently: an install's own record of how it starts is outside what the files' contracts check. */
const packageTargetSchema = acpPackageSchema.pick({ package: true }).extend({
  args: lenientList(z.string()),
  env: stringRecordSchema
});

/** The package at the version that was installed: the registry may already name a newer one. */
function pinned({ spec, version, separator }: { spec: string; version: string; separator: string }) {
  const versionAt = spec.lastIndexOf(separator);
  const name = versionAt > 0 ? spec.slice(0, versionAt) : spec;
  return `${name}${separator}${version}`;
}

/**
 * The agents installed from the ACP registry through AI Assistant or Air, as ones `acp.json` could name. Those the
 * registry ships only as a downloaded binary are left out: where the IDE unpacks it is not written down.
 */
export function parseRegistryAgents({ installed, registry }: { installed: string; registry: string }) {
  const installedRoot = acpInstalledSchema.safeParse(parseJson(installed)).data;
  const entries = acpRegistrySchema.safeParse(parseJson(registry)).data?.agents ?? [];
  const disabled = installedRoot?.disabledAgents ?? [];
  return Object.entries(installedRoot?.agents ?? {}).flatMap(([key, { agent }]) => {
    if (disabled.includes(key)) {
      return [];
    }

    const { id, name, version } = agent;
    // The install's own record says how that version starts; the registry may since have renamed the package
    const own = optionalJsonObjectSchema.parse(agent["distribution"]);
    const isSelfDescribed = PACKAGE_LAUNCHERS.some(({ command }) => jsonObjectSchema.safeParse(own?.[command]).success);
    const distribution = isSelfDescribed ? own : entries.find(candidate => candidate.id === id)?.distribution;
    const agentName = acpAgentName(`${name} (JetBrains)`);
    if (agentName === undefined) {
      return [];
    }

    return PACKAGE_LAUNCHERS.flatMap(launcher => {
      const target = packageTargetSchema.safeParse(distribution?.[launcher.command]).data;
      if (target === undefined) {
        return [];
      }

      return [
        {
          name: agentName,
          command: launcher.command,
          args: [
            ...launcher.leading,
            pinned({
              spec: target.package,
              version,
              separator: launcher.versionSeparator
            }),
            ...target.args
          ],
          env: target.env
        } satisfies AcpServer
      ];
    }).slice(0, 1);
  });
}

function textOf(file: string) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    // Neither file exists until an agent is installed from the registry
    return undefined;
  }
}

/** The IDE's registry files: what is installed, and all there is; only Windows' folders for them are known. */
export function registryFiles(environment: Readonly<Record<string, string | undefined>>) {
  const { APPDATA: roaming, LOCALAPPDATA: local } = environment;
  return roaming === undefined || local === undefined
    ? undefined
    : {
        installed: path.join(roaming, "JetBrains", "acp-agents", "installed.json"),
        registry: path.join(local, "JetBrains", "acp-agents", "registry.json")
      };
}

/** Reads the agents installed from the IDE's registry; none where it has no files. */
export function readRegistryAgents(files: ReturnType<typeof registryFiles>) {
  if (files === undefined) {
    return [];
  }

  const installed = textOf(files.installed);
  const registry = textOf(files.registry);
  return installed === undefined || registry === undefined
    ? []
    : parseRegistryAgents({
        installed,
        registry
      });
}
