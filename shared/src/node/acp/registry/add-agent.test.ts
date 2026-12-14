import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import operatingSystem from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { acpAgentName } from "@/shared/src/agent-contract.ts";
import { acpConfigPath, readAcpConfig } from "@/shared/src/node/acp/wire/acp-config.ts";

import { addRegistryAgent } from "./add-agent.ts";
import { removeAcpServer } from "./config-edit.ts";
import { parsePublicRegistry } from "./public-registry.ts";

const [agent] = parsePublicRegistry(
  JSON.stringify({
    agents: [
      {
        id: "one",
        name: "One",
        version: "1.0.0",
        distribution: {
          npx: {
            package: "@scope/one@1.0.0",
            args: ["--acp"]
          }
        }
      },
      { id: "broken" }
    ]
  })
);

describe("adding a registry agent", () => {
  let home = "";

  beforeEach(async () => {
    home = await mkdtemp(path.join(operatingSystem.tmpdir(), "acp-"));
    await mkdir(path.join(home, ".jetbrains"));
    await writeFile(
      acpConfigPath(home),
      JSON.stringify({
        default_mcp_settings: {
          use_idea_mcp: true
        },
        agent_servers: {
          Mine: {
            command: "mine"
          }
        }
      })
    );
  });

  afterEach(() =>
    rm(home, {
      recursive: true,
      force: true
    })
  );

  it("writes it beside what was there, and takes it out again", async () => {
    expect.assertions(3);

    if (agent === undefined) {
      return;
    }

    await addRegistryAgent({
      agent,
      home,
      locate: command => command
    });
    expect(readAcpConfig(acpConfigPath(home)).servers.at(-1)).toEqual({
      name: "One",
      command: "npx",
      args: ["-y", "@scope/one@1.0.0", "--acp"],
      env: {}
    });

    const name = acpAgentName("One");
    if (name !== undefined) {
      await removeAcpServer({
        file: acpConfigPath(home),
        name
      });
    }

    expect(readAcpConfig(acpConfigPath(home)).servers.map(server => server.name)).toEqual(["Mine"]);
    expect(JSON.parse(await readFile(acpConfigPath(home), "utf8"))).toHaveProperty("default_mcp_settings");
  });
});
