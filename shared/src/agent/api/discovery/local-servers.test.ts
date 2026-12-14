import { describe, expect, it } from "vitest";

import { baseUrl } from "@/shared/src/agent/api/api-types.ts";
import { closedBaseUrl, withServer } from "@/shared/src/agent/api/fake-server.ts";

import { isLocalServerReachable } from "./local-servers.ts";

describe("local servers", () => {
  it("probes the address's host and port within the short timeout", async () => {
    const probes: [string, number, number][] = [];
    async function probe({ host, port, timeoutMs }: { host: string; port: number; timeoutMs: number }) {
      probes.push([host, port, timeoutMs]);
      return true;
    }
    expect(
      await isLocalServerReachable({
        baseUrl: baseUrl("http://localhost:11434/v1"),
        probe
      })
    ).toBe(true);
    await isLocalServerReachable({
      baseUrl: baseUrl("https://example.test/v1"),
      probe
    });
    expect(probes[0]).toEqual(["localhost", 11434, 300]);
    expect(probes[1]).toEqual(["example.test", 443, 300]);
  });

  it("is not reachable when nothing answers", async () => {
    expect(
      await isLocalServerReachable({
        baseUrl: baseUrl("http://localhost:1234/v1"),
        probe: async () => false
      })
    ).toBe(false);
  });

  it("finds a listening port and not a closed one", async () => {
    await withServer({
      replies: {},
      async body(server) {
        expect(await isLocalServerReachable({ baseUrl: server.baseUrl })).toBe(true);
      }
    });
    expect(await isLocalServerReachable({ baseUrl: await closedBaseUrl() })).toBe(false);
  });
});
