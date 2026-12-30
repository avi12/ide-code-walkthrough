import { describe, expect, it } from "vitest";

import { createTurns } from "@/shared/src/node/turns/turns.ts";

import { newUserKeyText, openWithKey, sealWithKey, userKeySchema } from "./key-seal.ts";
import type { Keyring } from "./keyring.ts";
import { createUserKey } from "./user-key.ts";

const A_WHILE_MS = 11 * 60_000;

/** A keyring two IDEs share, which takes a moment to answer, as the real ones do. */
function fakeKeyring() {
  const kept: string[] = [];
  const turns = createTurns();
  const state = {
    asked: 0,
    isLocked: false,
    time: A_WHILE_MS
  };
  const keyring = {
    async find() {
      state.asked += 1;
      const [found] = kept;
      await Promise.resolve();

      if (state.isLocked) {
        throw new Error("locked");
      }

      return found === undefined ? undefined : `${found}\n`;
    },
    async store(secret) {
      await Promise.resolve();

      if (state.isLocked) {
        throw new Error("locked");
      }

      kept.unshift(secret);
    }
  } satisfies Keyring;
  return {
    kept,
    state,
    startIde: () =>
      createUserKey({
        keyring,
        inTurn: ({ run }) => turns(run),
        now: () => state.time
      })
  };
}

describe("the key secrets are sealed with", () => {
  it("is made once, whoever asks for it at the same time", async () => {
    const { startIde, kept } = fakeKeyring();
    const first = startIde();
    const second = startIde();
    const keys = await Promise.all([first.findOrCreate(), first.findOrCreate(), second.findOrCreate()]);
    expect(kept).toHaveLength(1);
    expect(new Set(keys.map(key => key.toString("base64"))).size).toBe(1);
    expect(await startIde().find()).toEqual(keys[0]);
  });

  it("is asked of the keyring once", async () => {
    const { startIde, kept, state } = fakeKeyring();
    kept.push(newUserKeyText());
    const userKey = startIde();
    await Promise.all([userKey.find(), userKey.find()]);
    await userKey.find();
    expect(state.asked).toBe(1);
  });

  it("is looked for each time while there is none", async () => {
    const { startIde, kept } = fakeKeyring();
    const userKey = startIde();
    await expect(userKey.find()).rejects.toThrow("no key");
    kept.push(newUserKeyText());
    expect(await userKey.find()).toBeDefined();
  });

  it("is not made anew while the keyring is locked, which is not asked again and again", async () => {
    const { startIde, kept, state } = fakeKeyring();
    const secret = newUserKeyText();
    kept.push(secret);
    state.isLocked = true;
    const userKey = startIde();
    await expect(Promise.all([userKey.find(), userKey.find()])).rejects.toThrow("locked");
    await expect(userKey.find()).rejects.toThrow("locked");
    expect(state.asked).toBe(1);
    await expect(userKey.findOrCreate()).rejects.toThrow("locked");
    expect(state.asked).toBe(2);
    state.isLocked = false;
    await expect(userKey.find()).rejects.toThrow("locked");
    state.time += A_WHILE_MS;
    expect(await userKey.find()).toEqual(userKeySchema.parse(secret));
    expect(kept).toEqual([secret]);
  });

  it("is made anew in place of a damaged one, which another IDE then goes over to", async () => {
    const { startIde, kept, state } = fakeKeyring();
    kept.push(newUserKeyText());
    const other = startIde();
    await other.find();
    kept.unshift("damaged");
    const made = await startIde().findOrCreate();
    expect(await other.find()).not.toEqual(made);
    state.time += A_WHILE_MS;
    expect(await other.findAgain()).toEqual(made);
  });
});

describe("a text sealed with a key", () => {
  const key = userKeySchema.parse(newUserKeyText());
  const text = "cookies: é, עברית";

  it("opens with that key alone, and only unchanged", () => {
    const sealed = sealWithKey({
      key,
      text
    });
    expect(sealed).not.toContain("cookies");
    expect(
      openWithKey({
        key,
        sealed
      })
    ).toBe(text);
    expect(() =>
      openWithKey({
        key: userKeySchema.parse(newUserKeyText()),
        sealed
      })
    ).toThrow();
    const changed = Buffer.from(sealed, "base64");
    changed.writeUInt8(changed.readUInt8(changed.length - 1) ^ 1, changed.length - 1);
    expect(() =>
      openWithKey({
        key,
        sealed: changed.toString("base64")
      })
    ).toThrow();
  });
});
