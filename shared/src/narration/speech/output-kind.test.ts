import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { OutputDevice } from "@/shared/src/model.ts";

import { outputKind } from "./output-kind.ts";

describe("outputKind", () => {
  it.each([
    ["Speakers (Realtek(R) Audio)", "speakers"],
    ["Headset Earphone (GameDAC Chat)", "headphones"],
    ["Avi's AirPods Pro", "headphones"],
    ["LG C2 (NVIDIA High Definition Audio)", "display"],
    ["HDA Intel PCH, HDMI 0", "display"],
    ["USB Audio", "speakers"]
  ])("reads %s as %s", (name, kind) => {
    expect(outputKind(brand<OutputDevice>(name))).toBe(kind);
  });
});
