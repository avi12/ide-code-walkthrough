// One key for every secret this app keeps, so that a keyring, which takes only short ones, holds the key and a file of
// any length is sealed with it.
import type { SharedTurns } from "@/shared/src/node/turns/shared-turns.ts";

import { newUserKeyText, userKeySchema } from "./key-seal.ts";
import type { UserKey } from "./key-seal.ts";
import type { Keyring } from "./keyring.ts";

/** How long a keyring is left alone after an answer that did not help: everything read aloud would ask it again. */
const REST_MS = 10 * 60_000;

/** The key in the user's `keyring`, made in a turn no other IDE has at the same time. */
export function createUserKey({
  keyring,
  inTurn,
  now = Date.now
}: {
  keyring: Keyring;
  inTurn: SharedTurns;
  /** The seam tests fake. */
  now?: () => number;
}) {
  let asked: Promise<UserKey | undefined> | undefined;
  let askedAt = 0;
  let isRefused = false;

  function askAnew() {
    asked = undefined;
    isRefused = false;
  }

  function hasRested() {
    return now() - askedAt > REST_MS;
  }

  /** What is no key of ours counts as none: nothing can be opened with it. */
  async function read() {
    return userKeySchema.safeParse(await keyring.find()).data;
  }

  /** Asks the keyring once for everybody who waits, and remembers a key and a refusal, but not that there is none. */
  async function look() {
    const isAskedAgain = isRefused && hasRested();
    if (isAskedAgain) {
      askAnew();
    }

    if (asked === undefined) {
      askedAt = now();
      asked = read();
    }

    const answer = asked;
    try {
      const key = await answer;
      const isStillNone = key === undefined && asked === answer;
      if (isStillNone) {
        askAnew();
      }

      return key;
    } catch (error) {
      isRefused = asked === answer;
      throw error;
    }
  }

  /** Rejects when there is none, or the keyring does not say. */
  async function find() {
    const key = await look();
    if (key === undefined) {
      throw new Error("There is no key yet");
    }

    return key;
  }

  /** Read back: a keyring's tool may say nothing of a failure. */
  async function create() {
    await keyring.store(newUserKeyText());
    return find();
  }

  return {
    find,
    /** For what the key did not open: another IDE may have put a new one in the place of a damaged one since. */
    findAgain() {
      if (hasRested()) {
        askAnew();
      }

      return find();
    },
    /**
     * For a secret somebody wants kept now, so a refusal is not left at that. Makes a key only when there is none for
     * sure: what is sealed already opens with the one before alone.
     */
    async findOrCreate() {
      if (isRefused) {
        askAnew();
      }

      return (await look()) ?? inTurn({ run: async () => (await look()) ?? create() });
    }
  };
}
