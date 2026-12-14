import { describe, expect, it } from "vitest";

import { modelId } from "@/shared/src/index.ts";

import {
  agentChoiceById,
  agentChoiceId,
  chooseStepEffort,
  chooseStepModel,
  clampRate,
  CONFIG_KEYS,
  readSettings,
  stepSettingsOf,
  withEntry
} from "./settings-model.ts";
import type { ConfigKey } from "./settings-model.ts";

function readerOf(values: Partial<Record<ConfigKey, unknown>>) {
  return { get: (key: ConfigKey) => values[key] };
}

describe("readSettings", () => {
  it("falls back to defaults when nothing is set", () => {
    const settings = readSettings(readerOf({}));
    expect(settings.agent).toEqual({ kind: "auto" });
    expect(settings.narration.isEnabled).toBe(true);
    expect(settings.narration.isAutoPlay).toBe(false);
    expect(settings.narration.voice).toBe("en-US-AriaNeural");
    expect(settings.micMode).toBe("voiceTyping");
  });

  it("reads the retired Gemini Live mic mode as voice typing", () => {
    expect(readSettings(readerOf({ [CONFIG_KEYS.MIC_MODE]: "geminiLive" })).micMode).toBe("voiceTyping");
    expect(readSettings(readerOf({ [CONFIG_KEYS.MIC_MODE]: "windowsVoiceTyping" })).micMode).toBe("voiceTyping");
  });

  it("reads a fixed agent, its model and a supported effort", () => {
    const settings = readSettings(
      readerOf({
        [CONFIG_KEYS.AGENT]: "claude",
        [CONFIG_KEYS.MODELS]: {
          claude: " sonnet ",
          codex: ""
        },
        [CONFIG_KEYS.EFFORTS]: {
          claude: "high",
          opencode: "low"
        }
      })
    );
    expect(settings.agent).toEqual({
      kind: "fixed",
      agent: "claude"
    });
    expect(settings.model("claude")).toBe("sonnet");
    expect(settings.model("codex")).toBeUndefined();
    expect(settings.effort("claude")).toBe("high");
    expect(settings.effort("opencode")).toBeUndefined();
  });

  it("ignores an unknown agent, a malformed map and a bad address", () => {
    const settings = readSettings(
      readerOf({
        [CONFIG_KEYS.AGENT]: "nope",
        [CONFIG_KEYS.MODELS]: "not a map",
        [CONFIG_KEYS.BASE_URLS]: {
          ollama: "not a url",
          "lm-studio": "http://localhost:1234"
        },
        [CONFIG_KEYS.MIC_MODE]: "shout"
      })
    );
    expect(settings.agent).toEqual({ kind: "auto" });
    expect(settings.model("claude")).toBeUndefined();
    expect(settings.baseUrl("ollama")).toBeUndefined();
    expect(settings.baseUrl("lm-studio")).toBe("http://localhost:1234");
    expect(settings.micMode).toBe("voiceTyping");
  });
});

describe("agent choice", () => {
  it("round-trips through its id", () => {
    expect(agentChoiceId(agentChoiceById("codex"))).toBe("codex");
    expect(agentChoiceId(agentChoiceById("auto"))).toBe("auto");
    expect(agentChoiceId(agentChoiceById("muse"))).toBe("auto");
  });
});

describe("clampRate", () => {
  it("keeps the rate within the voice range", () => {
    expect(clampRate(500)).toBe(100);
    expect(clampRate(-90)).toBe(-50);
    expect(clampRate(12.4)).toBe(12);
    expect(clampRate("fast")).toBe(0);
  });
});

describe("withEntry", () => {
  it("sets, replaces and removes one agent entry without touching the rest", () => {
    expect(
      withEntry({
        current: {
          claude: "opus"
        },
        agent: "codex",
        value: "gpt-5"
      })
    ).toEqual({
      claude: "opus",
      codex: "gpt-5"
    });
    expect(
      withEntry({
        current: {
          claude: "opus"
        },
        agent: "claude",
        value: "haiku"
      })
    ).toEqual({ claude: "haiku" });
    expect(
      withEntry({
        current: {
          claude: "opus",
          codex: "x"
        },
        agent: "claude",
        value: undefined
      })
    ).toEqual({ codex: "x" });
    expect(
      withEntry({
        current: undefined,
        agent: "claude",
        value: "opus"
      })
    ).toEqual({ claude: "opus" });
  });
});

describe("the step's own choice", () => {
  it("follows the chat's until picked, then changes without it", async () => {
    const values: Partial<Record<ConfigKey, unknown>> = {
      [CONFIG_KEYS.AGENT]: "claude",
      [CONFIG_KEYS.MODELS]: {
        claude: "sonnet"
      },
      [CONFIG_KEYS.EFFORTS]: {
        claude: "high"
      }
    };
    const reader = readerOf(values);
    const writer = {
      update(key: ConfigKey, value: unknown) {
        values[key] = value;
        return Promise.resolve();
      }
    };
    const claude = agentChoiceById("claude");
    if (claude.kind !== "fixed") {
      throw new Error("claude is an agent");
    }

    function step() {
      return stepSettingsOf({
        settings: readSettings(reader),
        reader
      });
    }

    expect(step().model(claude.agent)).toBe("sonnet");
    expect(step().effort(claude.agent)).toBe("high");

    await chooseStepModel({
      reader,
      writer,
      choice: claude,
      model: modelId("opus")
    });
    await chooseStepEffort({
      reader,
      writer,
      agent: claude.agent,
      effort: undefined
    });

    expect(step().model(claude.agent)).toBe("opus");
    expect(step().effort(claude.agent)).toBeUndefined();
    expect(readSettings(reader).model(claude.agent)).toBe("sonnet");
    expect(readSettings(reader).effort(claude.agent)).toBe("high");
  });
});
