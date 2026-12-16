import { describe, expect, it, vi } from "vitest";

import { API_PROVIDERS } from "@/shared/src/agent/api/api-types.ts";
import { createVerifiedProviders } from "@/shared/src/host/agent-setup/verified-providers.ts";

const provider = API_PROVIDERS.find(candidate => candidate.defaultBaseUrl !== undefined) ?? expect.unreachable();

describe("createVerifiedProviders", () => {
  it("asks the provider once for a key it accepted", async () => {
    const verify = vi.fn().mockResolvedValue({
      isOk: true,
      message: ""
    });
    const verified = createVerifiedProviders(verify);
    const access = {
      provider,
      address: undefined,
      key: "good"
    };

    expect(await verified.isAccepted(access)).toBe(true);
    expect(await verified.isAccepted(access)).toBe(true);
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it("asks again about a key it refused", async () => {
    const verify = vi.fn().mockResolvedValue({
      isOk: false,
      message: ""
    });
    const verified = createVerifiedProviders(verify);
    const access = {
      provider,
      address: undefined,
      key: "bad"
    };

    expect(await verified.isAccepted(access)).toBe(false);
    expect(await verified.isAccepted(access)).toBe(false);
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it("counts a provider it cannot reach as not accepted", async () => {
    const verified = createVerifiedProviders(vi.fn().mockRejectedValue(new Error("offline")));

    expect(
      await verified.isAccepted({
        provider,
        address: undefined,
        key: "any"
      })
    ).toBe(false);
  });
});
