import { describe, expect, it } from "vitest";

import {
  chatId,
  lineNumber,
  lineRange,
  modelId,
  projectPath,
  ratePercent,
  sessionId,
  turnId,
  voiceName
} from "@/shared/src/walkthrough/model/brands.ts";

import { areaById, areaName, inferArea, inferredAreaName, knownArea, MAX_AREA_NAME_LENGTH } from "./area.ts";

function path(raw: string) {
  const value = projectPath(raw);
  if (value === undefined) {
    throw new Error(`not a project path: ${raw}`);
  }

  return value;
}

describe("area", () => {
  it("the folders a file sits in say which part of the system it is", () => {
    expect(inferArea(path("apps/web/src/App.svelte"))).toBe("frontend");
    expect(inferArea(path("backend/src/server.ts"))).toBe("backend");
    expect(inferArea(path("src/main/kotlin/api/Router.kt"))).toBe("backend");
    expect(inferArea(path("db/migrations/001.sql"))).toBe("data");
    expect(inferArea(path("deploy/Dockerfile"))).toBe("infra");
    expect(inferArea(path("packages/shared/types.ts"))).toBe("shared");
    expect(inferArea(path("README.md"))).toBeUndefined();
  });

  it("a markup file with no telling folder is frontend, and the agent's own area wins when it names one", () => {
    expect(inferArea(path("src/Button.tsx"))).toBe("frontend");
    expect(areaById(" Backend ")).toBe("backend");
    expect(areaById("middle")).toBeUndefined();
  });

  it("a step with no telling area is filed under the folder it lives in", () => {
    expect(inferredAreaName(path("src/entrypoints/badge.content/index.ts"))).toBe("Entrypoints");
    expect(inferredAreaName(path("src/quality-badge/x.ts"))).toBe("Quality badge");
    expect(inferredAreaName(path("README.md"))).toBeUndefined();
    expect(inferredAreaName(path("backend/x.ts"))).toBe("Backend");
  });

  it("an area name is trimmed, cut to its limit and never blank", () => {
    expect(areaName("  Content script ")).toBe("Content script");
    expect(areaName("x".repeat(MAX_AREA_NAME_LENGTH + 1))).toBe("x".repeat(MAX_AREA_NAME_LENGTH));
    expect(areaName("   ")).toBeUndefined();
    expect(areaName(undefined)).toBeUndefined();
    const name = areaName("backend");
    expect(name === undefined ? undefined : knownArea(name)).toBe("backend");
    const own = areaName("Main world");
    expect(own === undefined ? "none" : knownArea(own)).toBeUndefined();
  });
});

describe("brands", () => {
  it("line numbers are positive integers and ranges do not end before they start", () => {
    expect(lineNumber(1)).toBe(1);
    expect(lineNumber(0)).toBeUndefined();
    expect(lineNumber(1.5)).toBeUndefined();
    expect(
      lineRange({
        start: 3,
        end: 9
      })
    ).toEqual({
      start: 3,
      end: 9
    });
    expect(
      lineRange({
        start: 5,
        end: 2
      })
    ).toBeUndefined();
    expect(
      lineRange({
        start: 0,
        end: 2
      })
    ).toBeUndefined();
  });

  it("names and ids are never blank", () => {
    expect(modelId("  opus ")).toBe("opus");
    expect(modelId("  ")).toBeUndefined();
    expect(modelId(undefined)).toBeUndefined();
    expect(sessionId("")).toBeUndefined();
    expect(voiceName("en-US-AriaNeural")).toBe("en-US-AriaNeural");
    expect(chatId(" ")).toBeUndefined();
    expect(turnId(3)).toBe(3);
    expect(turnId(1.5)).toBeUndefined();
  });

  it("a rate stays within -50..100", () => {
    expect(ratePercent(-50)).toBe(-50);
    expect(ratePercent(100)).toBe(100);
    expect(ratePercent(101)).toBeUndefined();
    expect(ratePercent(-51)).toBeUndefined();
  });

  it("project paths are normalized or rejected", () => {
    expect(projectPath(" a\\b.kt ")).toBe("a/b.kt");
    expect(projectPath("./a/b.kt")).toBe("a/b.kt");
    expect(projectPath("D:\\x\\b.kt")).toBeUndefined();
    expect(projectPath("/abs/b.kt")).toBeUndefined();
    expect(projectPath("a/../../b.kt")).toBeUndefined();
    expect(projectPath("")).toBeUndefined();
  });
});
