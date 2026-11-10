import { describe, expect, it } from "vitest";
import { baseUrl } from "./api-types.ts";
import { closedBaseUrl, withServer } from "./fake-server.ts";
import { isLocalServerReachable } from "./local-servers.ts";

describe("local servers", () => {
  it("probes the address's host and port within the short timeout", async () => {
    const probes: [string, number, number][] = [];
    const probe = async (host: string, port: number, timeout: number): Promise<boolean> => {
      probes.push([host, port, timeout]);
      return true;
    };
    expect(await isLocalServerReachable(baseUrl("http://localhost:11434/v1"), probe)).toBe(true);
    await isLocalServerReachable(baseUrl("https://example.test/v1"), probe);
    expect(probes[0]).toEqual(["localhost", 11434, 300]);
    expect(probes[1]).toEqual(["example.test", 443, 300]);
  });

  it("is not reachable when nothing answers", async () => {
    expect(await isLocalServerReachable(baseUrl("http://localhost:1234/v1"), async () => false)).toBe(false);
  });

  it("finds a listening port and not a closed one", async () => {
    await withServer({}, async (server) => {
      expect(await isLocalServerReachable(server.baseUrl)).toBe(true);
    });
    expect(await isLocalServerReachable(await closedBaseUrl())).toBe(false);
  });
});
