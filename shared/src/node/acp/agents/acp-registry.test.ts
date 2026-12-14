import { describe, expect, it } from "vitest";

import { parseRegistryAgents } from "./acp-registry.ts";

const installed = JSON.stringify({
  agents: {
    "acp.registry.one": {
      agent: {
        id: "one",
        name: "One",
        version: "1.2.0"
      }
    },
    "acp.registry.off": {
      agent: {
        id: "off",
        name: "Off",
        version: "1.0.0"
      }
    }
  },
  disabledAgents: ["acp.registry.off"]
});

const registry = JSON.stringify({
  agents: ["one", "off"].map(id => ({
    id,
    distribution: {
      npx: {
        package: `@scope/${id}@9.9.9`,
        args: ["--acp"]
      }
    }
  }))
});

describe("parseRegistryAgents", () => {
  it("starts an installed agent at its installed version and skips a disabled one", () => {
    expect(
      parseRegistryAgents({
        installed,
        registry
      })
    ).toEqual([
      {
        name: "One (JetBrains)",
        command: "npx",
        args: ["-y", "@scope/one@1.2.0", "--acp"],
        env: {}
      }
    ]);
  });

  it("keeps the package name of the install when the registry renamed it", () => {
    const renamed = JSON.stringify({
      agents: {
        "acp.registry.one": {
          agent: {
            id: "one",
            name: "One",
            version: "1.2.0",
            distribution: {
              npx: {
                package: "@old/one@1.2.0"
              }
            }
          }
        }
      }
    });

    expect(
      parseRegistryAgents({
        installed: renamed,
        registry
      })[0]?.args
    ).toEqual(["-y", "@old/one@1.2.0"]);
  });

  it("reads unusable files as no agents", () => {
    expect(
      parseRegistryAgents({
        installed: "{",
        registry
      })
    ).toEqual([]);
  });
});
