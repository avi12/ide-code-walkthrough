import { describe, expect, it, vi } from "vitest";

import { readPublicList, readPublicVoices } from "./public-list.ts";

const SCRIPT =
  'var a=1;list=[{name:"orbit",label:"Orbit",description:"Energetic \\u00b7 Deeper voice"},{name:"capella",\nlabel:"Capella",description:"Serene \\u00b7 Higher voice"},{name:"not an id",label:"Odd",description:"x"}];';
const PAGE =
  '<script async src="https://gemini.gstatic.com/_/mss/web/_/js/k=ui.en.x.O/d=1/ed=1/ti=1/m=_b?wli=ui" nonce="x"></script>';

describe("Google's public list", () => {
  it("has the voices its script names, and leaves out what is no voice", () => {
    expect(readPublicList(SCRIPT)).toEqual([
      {
        serverId: "orbit",
        shortName: "google-Orbit",
        locale: "mul",
        description: "Energetic · Deeper voice"
      },
      {
        serverId: "capella",
        shortName: "google-Capella",
        locale: "mul",
        description: "Serene · Higher voice"
      }
    ]);
  });

  it("is found from the page, in the one module that carries it", async () => {
    const fetchModule = vi.fn(() => Promise.resolve(SCRIPT));
    const voices = await readPublicVoices({
      fetchPage: () => Promise.resolve(PAGE),
      fetchModule
    });
    expect(voices?.map(({ serverId }) => serverId)).toEqual(["orbit", "capella"]);
    expect(fetchModule).toHaveBeenCalledWith(
      "https://gemini.gstatic.com/_/mss/web/_/js/k=ui.en.x.O/d=0/ed=1/ti=1/m=hhkX1d?wli=ui"
    );
  });

  it.each([
    ["no page", undefined, SCRIPT],
    ["a page without the script", "<html></html>", SCRIPT],
    ["a script of another site", PAGE.replace("gemini.gstatic.com", "example.com"), SCRIPT],
    ["a script without the list", PAGE, "var a=1;"]
  ])("is none with %s", async (_case, page, script) => {
    const voices = await readPublicVoices({
      fetchPage: () => Promise.resolve(page),
      fetchModule: () => Promise.resolve(script)
    });
    expect(voices).toBeUndefined();
  });
});
