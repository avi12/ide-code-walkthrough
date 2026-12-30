import { describe, expect, it, vi } from "vitest";

import { API_PROVIDERS } from "@/shared/src/agent/api/api-types.ts";
import { createVerifiedProviders } from "@/shared/src/host/agent-setup/verified-providers.ts";

const ACCESS = {
  provider: API_PROVIDERS.find(candidate => candidate.defaultBaseUrl !== undefined) ?? expect.unreachable(),
  address: undefined,
  key: "any"
};

describe("createVerifiedProviders", () => {
  it.each([
    ["once for a key it accepted", true, 1],
    ["again about a key it refused", false, 2]
  ])("asks the provider %s", async (_, isOk, calls) => {
    const verify = vi.fn().mockResolvedValue({
      isOk,
      message: ""
    });
    const verified = createVerifiedProviders(verify);

    expect(await verified.isAccepted(ACCESS)).toBe(isOk);
    expect(await verified.isAccepted(ACCESS)).toBe(isOk);
    expect(verify).toHaveBeenCalledTimes(calls);
  });

  it("counts a provider it cannot reach as not accepted", async () => {
    const verified = createVerifiedProviders(vi.fn().mockRejectedValue(new Error("offline")));

    expect(await verified.isAccepted(ACCESS)).toBe(false);
  });
});
