import { z } from "zod";

// Each tool's own list of its models, read out of the text it keeps or prints; anything unexpected is skipped.
import type { ListedModel } from "@/shared/src/agent/models/model-catalog.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { lenientList, lenientObject, optionalNonBlankSchema } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { nonBlank } from "@/shared/src/text.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";

const claudeCatalogSchema = z.object({
  catalog: lenientObject({
    config: lenientObject({
      models: lenientList(
        z.object({
          id: optionalNonBlankSchema,
          name: optionalNonBlankSchema,
          runtime: lenientObject({ family: optionalNonBlankSchema }),
          section: z.unknown().optional()
        })
      )
    })
  })
});

const codexCacheSchema = z.object({
  models: lenientList(
    z.object({
      slug: optionalNonBlankSchema,
      display_name: optionalNonBlankSchema,
      visibility: z.unknown().optional()
    })
  )
});

const opencodeModelSchema = z.object({ name: optionalNonBlankSchema });

function listedModel({
  id,
  name,
  family,
  isListed
}: {
  id: string | undefined;
  name: string | undefined;
  family?: string | undefined;
  isListed: boolean;
}) {
  const parsedId = modelId(nonBlank(id));
  if (parsedId === undefined) {
    return [] satisfies ListedModel[];
  }

  return [
    {
      id: parsedId,
      name: nonBlank(name) ?? parsedId,
      ...(family === undefined ? {} : { family }),
      isListed
    }
  ] satisfies ListedModel[];
}

/** Claude Code's cached catalog; only its main section is offered, the rest are older models. */
export function parseClaudeCatalog(text: string) {
  const root = claudeCatalogSchema.safeParse(parseJson(text)).data;
  return (root?.catalog?.config?.models ?? []).flatMap(({ id, name, runtime, section }) =>
    listedModel({
      id,
      name: name === undefined ? undefined : `Claude ${name}`,
      family: runtime?.family,
      isListed: section === "main"
    })
  );
}

export function parseCodexCache(text: string) {
  const root = codexCacheSchema.safeParse(parseJson(text)).data;
  return (root?.models ?? []).flatMap(model =>
    listedModel({
      id: model.slug,
      name: model.display_name,
      isListed: model.visibility === "list"
    })
  );
}

/** `opencode models --verbose`: a `provider/model` line, then that model's JSON, over and over. */
export function parseOpencodeModels(output: string) {
  const parts = output.replaceAll("\r\n", "\n").split(/^([^\s{}][^\s]*\/[^\s]+)$/m);
  return parts.flatMap((id, index) => {
    // Splitting on a capture puts the ids at the odd places, each before its JSON
    if (index % 2 === 0) {
      return [];
    }

    const details = opencodeModelSchema.safeParse(parseJson(parts[index + 1] ?? "")).data;
    return listedModel({
      id,
      name: details?.name,
      isListed: true
    });
  });
}

/** `agy models`: an id, a tab and its name on each line, after a line saying it is fetching. */
export function parseAgyModels(output: string) {
  return output.split(/\r?\n/).flatMap(line => {
    const [id, name] = line.split("\t");
    return name === undefined
      ? []
      : listedModel({
          id,
          name,
          isListed: true
        });
  });
}
