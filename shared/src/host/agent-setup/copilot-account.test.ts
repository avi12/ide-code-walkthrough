import { describe, expect, it, vi } from "vitest";

import type { NoticeOffer } from "@/shared/src/host/host-ports.ts";

import { createCopilotAccount } from "./copilot-account.ts";

function setup(signIn: (signal: AbortSignal) => Promise<void>) {
  const offers: NoticeOffer[] = [];
  const notifier = {
    info: vi.fn(),
    warn: vi.fn(),
    offer(offer: NoticeOffer) {
      offers.push(offer);
    }
  };
  const started = vi.fn(signIn);
  const account = createCopilotAccount({
    notifier,
    source: {
      acquire: () => Promise.resolve({ kind: "signedOut" }),
      signIn: started
    }
  });
  return {
    account,
    notifier,
    offers,
    started
  };
}

describe("the account Copilot answers", () => {
  it("is signed in to only once the user takes the offer", async () => {
    const { account, notifier, offers, started } = setup(() => Promise.resolve());
    account.offerSignIn();
    expect(offers[0]?.action).toBe("Sign in to Microsoft");
    expect(started).not.toHaveBeenCalled();
    offers[0]?.run();
    await vi.waitFor(() => expect(notifier.info).toHaveBeenCalledOnce());
    expect(notifier.warn).not.toHaveBeenCalled();
  });

  it("says why a sign-in did not finish", async () => {
    const { account, notifier, offers } = setup(() => Promise.reject(new Error("the window closed")));
    account.offerSignIn();
    offers[0]?.run();
    await vi.waitFor(() => expect(notifier.warn).toHaveBeenCalledWith(expect.stringContaining("the window closed")));
  });

  it("ends a sign-in with its host, without a word", async () => {
    const { account, notifier, offers, started } = setup(
      signal =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        })
    );
    account.offerSignIn();
    offers[0]?.run();
    account.dispose();
    await expect(started.mock.results[0]?.value).rejects.toThrow("aborted");
    expect(notifier.warn).not.toHaveBeenCalled();
  });
});
