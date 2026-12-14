// Which logo a model or an agent has, worked out from the catalogs' own ids and names: no vendor is listed here.
import type { RegistryAgent } from "@/shared/src/node/acp/registry/registry-schema.ts";

import { brandLogoUrl, labLogoUrl, providerLogoUrl } from "./sources.ts";
import type { LogoCatalog } from "./sources.ts";

/** Words that say what kind of thing an id names rather than whose it is. */
const KIND_WORDS: ReadonlySet<string> = new Set(["acp", "agent", "api", "cli", "code"]);

/** How many models must start with a word before it alone says whose an otherwise unknown name is. */
const FAMILY_SIZE = 3;

/** A name's words and numbers, so `qwen2.5-coder`, `Qwen 2.5 Coder` and `qwen-2-5-coder` read alike. */
function wordsOf(text: string) {
  return text.toLowerCase().match(/[a-z]+|\d+/g) ?? [];
}

function coreOf(text: string) {
  return wordsOf(text).filter(word => !KIND_WORDS.has(word));
}

/** The lab most models go by, for every leading run of words of their ids, names and families. */
function labsByPrefix(models: LogoCatalog["models"]) {
  const votes = new Map<string, Map<string, number>>();
  for (const { lab, id, name, family } of models) {
    const prefixes = new Set(
      [id, name, family ?? ""].flatMap(text => {
        const words = wordsOf(text);
        return words.map((_, index) => words.slice(0, index + 1).join("-"));
      })
    );
    for (const prefix of prefixes) {
      const tally = votes.get(prefix) ?? new Map<string, number>();
      tally.set(lab, (tally.get(lab) ?? 0) + 1);
      votes.set(prefix, tally);
    }
  }

  return new Map(
    [...votes].flatMap(([prefix, tally]) => {
      const total = [...tally.values()].reduce((sum, count) => sum + count, 0);
      const winner = [...tally].find(([, count]) => count * 2 > total);
      const isTelling = winner !== undefined && prefix.length > 1;
      return isTelling
        ? [
            [
              prefix,
              {
                lab: winner[0],
                total
              }
            ] as const
          ]
        : [];
    })
  );
}

interface Named {
  readonly url: string;
  readonly ids: readonly string[];
}

/** The entry with one of the names; else the one whose name holds all of its words with the fewest others. */
/** How many words the name holds beyond the wanted ones; undefined where one of those is missing. */
function extraWords({ id, words }: { id: string; words: readonly string[] }) {
  const held = coreOf(id);
  return words.every(word => held.includes(word)) ? held.length - words.length : undefined;
}

function findNamed({ entries, names }: { entries: readonly Named[]; names: readonly string[] }) {
  const wanted = names.map(coreOf).filter(words => words.length > 0);
  for (const words of wanted) {
    const joined = words.join("");
    const exact = entries.find(({ ids }) => ids.some(id => coreOf(id).join("") === joined));
    if (exact) {
      return {
        exact: exact.url,
        partial: undefined
      };
    }
  }

  const candidates = entries.flatMap(({ url, ids }) =>
    ids.map(id => ({
      url,
      id
    }))
  );
  const holding = wanted.flatMap(words =>
    candidates
      .map(({ url, id }) => ({
        url,
        extra: extraWords({
          id,
          words
        })
      }))
      .filter(({ extra }) => extra !== undefined)
      .toSorted((first, second) => Number(first.extra) - Number(second.extra))
  );
  return {
    exact: undefined,
    partial: holding[0]?.url
  };
}

/** Looks logos up in one reading of the catalogs and of the ACP registry. */
export function createLogoMatcher({
  catalog,
  agents
}: {
  catalog: LogoCatalog;
  agents: readonly Pick<RegistryAgent, "id" | "name" | "icon">[];
}) {
  const labs = new Set(catalog.models.map(model => model.lab));
  const prefixes = labsByPrefix(catalog.models);
  const registry = agents.flatMap(({ id, name, icon }) =>
    icon?.startsWith("https://")
      ? [
          {
            url: icon,
            ids: [id, name]
          }
        ]
      : []
  );
  const providers = catalog.providers.map(({ id, name }) => ({
    url: providerLogoUrl(id),
    ids: [id, name]
  }));

  function labOf(text: string) {
    const words = wordsOf(text);
    for (let length = words.length; length > 0; length--) {
      const found = prefixes.get(words.slice(0, length).join("-"));
      // One shared word is chance (`north-star` is not Cohere's North) unless a version follows or many go by it
      const isChance =
        length === 1 && words.length > 1 && Number.isNaN(Number(words[1])) && (found?.total ?? 0) < FAMILY_SIZE;
      if (found !== undefined && !isChance) {
        return found.lab;
      }
    }

    return words[0] !== undefined && labs.has(words[0]) ? words[0] : undefined;
  }

  /** Where a maker's logo may be, best first: the catalog has one for only some of its labs. */
  function makerLogos(lab: string) {
    const [first = lab] = lab.split("-");
    const own = providers.filter(({ ids: [id = ""] }) => id === lab);
    // `amazon` is only there as `amazon-bedrock`
    const offshoots = providers.filter(({ ids: [id = ""] }) => id.startsWith(`${lab}-`));
    return [
      ...new Set([
        labLogoUrl(lab),
        ...own.map(({ url }) => url),
        brandLogoUrl(lab.replaceAll(/[^a-z0-9]/g, "")),
        brandLogoUrl(first),
        ...offshoots.map(({ url }) => url)
      ])
    ];
  }

  return {
    /** Where the logo of whoever made the model may be; `texts` are its id and its name, the surer one first. */
    modelLogos(texts: readonly string[]) {
      for (const text of texts) {
        // A router's id leads with its own folder (`openrouter/anthropic/claude-…`): the model is the last part
        const lab = labOf(text.slice(text.lastIndexOf("/") + 1));
        if (lab !== undefined) {
          return makerLogos(lab);
        }
      }

      return [];
    },
    /** An agent's logo, by any name it goes by: the registry's, else the provider's, else its maker's. */
    agentLogo(names: readonly string[]) {
      const inRegistry = findNamed({
        entries: registry,
        names
      });
      const inProviders = findNamed({
        entries: providers,
        names
      });
      const lab = names.map(name => coreOf(name).join("-")).find(name => labs.has(name));
      const maker = names.map(name => labOf(coreOf(name).join("-"))).find(found => found !== undefined);
      return (
        inRegistry.exact ??
        inProviders.exact ??
        (lab === undefined ? undefined : labLogoUrl(lab)) ??
        inRegistry.partial ??
        inProviders.partial ??
        (maker === undefined ? undefined : labLogoUrl(maker))
      );
    }
  };
}

export type LogoMatcher = ReturnType<typeof createLogoMatcher>;
