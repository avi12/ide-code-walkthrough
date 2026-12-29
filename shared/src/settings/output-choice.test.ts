import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { OutputDevice } from "@/shared/src/model.ts";

import { outputChoices } from "./output-choice.ts";

const SPEAKERS = brand<OutputDevice>("Speakers (Realtek)");
const HEADSET = brand<OutputDevice>("Headset (USB)");

function labels(options: Parameters<typeof outputChoices>[0]) {
  return outputChoices(options).map(({ label }) => label);
}

describe("outputChoices", () => {
  it("lists the system's default first, then the devices", () => {
    expect(
      outputChoices({
        devices: [SPEAKERS, HEADSET],
        chosen: HEADSET
      })
    ).toEqual([
      {
        device: undefined,
        label: "System default",
        kind: "speakers"
      },
      {
        device: SPEAKERS,
        label: SPEAKERS,
        kind: "speakers"
      },
      {
        device: HEADSET,
        label: HEADSET,
        kind: "headphones"
      }
    ]);
  });

  it("keeps a chosen device that is not connected, and says so only once the devices are known", () => {
    expect(
      labels({
        devices: [SPEAKERS],
        chosen: HEADSET
      })
    ).toEqual(["System default", SPEAKERS, "Headset (USB) (not connected)"]);
    expect(
      labels({
        devices: undefined,
        chosen: HEADSET
      })
    ).toEqual(["System default", HEADSET]);
  });
});
