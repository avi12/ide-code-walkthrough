import { describe, expect, it } from "vitest";

import { createLogoMatcher } from "./matching.ts";
import { brandLogoUrl, labLogoUrl, parseCatalogs, providerLogoUrl, svgDataUrl } from "./sources.ts";

const catalog = parseCatalogs({
  models: JSON.stringify({
    "anthropic/claude-opus-5": {
      name: "Claude Opus 5",
      family: "claude-opus"
    },
    "anthropic/claude-opus-4": {
      name: "Claude Opus 4"
    },
    "anthropic/claude-haiku-4": {
      name: "Claude Haiku 4"
    },
    "alibaba/qwen3-coder": {
      name: "Qwen3 Coder",
      family: "qwen"
    },
    "google/gemma-4": {
      name: "Gemma 4",
      family: "gemma"
    },
    "cohere/north-mini-code": {
      name: "North Mini Code"
    },
    "amazon/nova-pro": {
      name: "Nova Pro"
    },
    "../evil/model": {
      name: "Evil"
    },
    "broken/entry": {
      family: "no-name"
    }
  }),
  providers: JSON.stringify({
    anthropic: {
      name: "Anthropic"
    },
    "ollama-cloud": {
      name: "Ollama Cloud"
    },
    "amazon-bedrock": {
      name: "Amazon Bedrock"
    }
  })
});
const matcher = createLogoMatcher({
  catalog,
  agents: [
    {
      id: "claude-acp",
      name: "Claude Agent",
      icon: "https://example.test/claude.svg"
    },
    {
      id: "factory-droid",
      name: "Factory Droid",
      icon: "https://example.test/droid.svg"
    },
    {
      id: "plain",
      name: "Plain",
      icon: "http://example.test/plain.svg"
    }
  ]
});

describe("modelLogos", () => {
  it("finds the maker of a listed model, and of one newer than the catalog", () => {
    expect(matcher.modelLogos(["claude-opus-5"])[0]).toBe(labLogoUrl("anthropic"));
    expect(matcher.modelLogos(["claude-sonnet-9"])[0]).toBe(labLogoUrl("anthropic"));
    expect(matcher.modelLogos(["qwen2.5-coder:7b"])[0]).toBe(labLogoUrl("alibaba"));
    expect(matcher.modelLogos(["openrouter/google/gemma-4-31b"])[0]).toBe(labLogoUrl("google"));
  });

  it("tries the name when the id says nothing, and gives up on an unknown one", () => {
    expect(matcher.modelLogos(["opus", "Claude Opus 5"])[0]).toBe(labLogoUrl("anthropic"));
    expect(matcher.modelLogos(["big-pickle"])).toEqual([]);
  });
});

describe("a maker the catalog has no logo of", () => {
  it("is looked for among the brand logos, then under the providers named after it", () => {
    expect(matcher.modelLogos(["nova-pro"])).toEqual([
      labLogoUrl("amazon"),
      brandLogoUrl("amazon"),
      providerLogoUrl("amazon-bedrock")
    ]);
  });
});

describe("a name that shares one word with a maker's model", () => {
  it("is not that maker's, unless a version follows the word", () => {
    expect(matcher.modelLogos(["north-star-alpha"])).toEqual([]);
    expect(matcher.modelLogos(["gemma-9-whatever"])[0]).toBe(labLogoUrl("google"));
  });
});

describe("agentLogo", () => {
  it("takes the registry's icon, else the provider's, by any of the agent's names", () => {
    expect(matcher.agentLogo(["claude", "Claude Agent"])).toBe("https://example.test/claude.svg");
    expect(matcher.agentLogo(["droid"])).toBe("https://example.test/droid.svg");
    expect(matcher.agentLogo(["anthropic-api"])).toBe(providerLogoUrl("anthropic"));
    expect(matcher.agentLogo(["ollama"])).toBe(providerLogoUrl("ollama-cloud"));
    expect(matcher.agentLogo(["plain"])).toBeUndefined();
  });
});

describe("untrusted data", () => {
  it("leaves out entries that do not fit, and what is not an SVG", () => {
    expect(catalog.models.map(model => model.lab)).toEqual([
      "anthropic",
      "anthropic",
      "anthropic",
      "alibaba",
      "google",
      "cohere",
      "amazon"
    ]);
    expect(svgDataUrl('<svg viewBox="0 0 1 1"></svg>')).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(svgDataUrl("<html><svg></svg></html>")).toBeUndefined();
  });
});
