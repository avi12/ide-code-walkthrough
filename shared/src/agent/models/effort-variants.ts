// Some tools list a model once per effort level, as `x-low` "X (Low)", `x-high` "X (High)". Here such rows become one
// model, and the level picked in the effort dropdown turns back into the id of its row.
import { EFFORTS } from "@/shared/src/agent-contract.ts";
import type { AgentRequest } from "@/shared/src/agent-contract.ts";
import { Effort } from "@/shared/src/agent-contract.ts";
import type { ModelId } from "@/shared/src/model.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";

import type { ListedModel } from "./model-catalog.ts";

const ID_LEVEL = new RegExp(`^(.+)-(${EFFORTS.join("|")})$`);
const NAME_LEVEL = /^(.+?)\s*\((?:low|medium|high|xhigh|extra high|extra|max)\)$/i;
/** The level a model is asked at when none is picked: the first of these it has. */
const PREFERRED_LEVELS: readonly Effort[] = [Effort.HIGH, Effort.MEDIUM];

function variantOf(model: ListedModel) {
  const [, base, level] = ID_LEVEL.exec(model.id) ?? [];
  const name = NAME_LEVEL.exec(model.name ?? "")?.[1];
  const effort = EFFORTS.find(candidate => candidate === level);
  const id = modelId(base);
  const isVariant = id !== undefined && name !== undefined && effort !== undefined;
  return isVariant
    ? {
        id,
        name,
        effort
      }
    : undefined;
}

/** Each model once, in the order first listed, with the id of each of its effort levels. */
export function collapseEffortVariants(models: readonly ListedModel[]) {
  const collapsed = new Map<ModelId, ListedModel>();
  for (const model of models) {
    const variant = variantOf(model);
    if (variant === undefined) {
      collapsed.set(model.id, {
        ...collapsed.get(model.id),
        ...model
      });
      continue;
    }

    const known = collapsed.get(variant.id);
    collapsed.set(variant.id, {
      ...(known ?? {
        id: variant.id,
        name: variant.name,
        isListed: model.isListed
      }),
      variants: {
        ...known?.variants,
        [variant.effort]: model.id
      }
    });
  }
  return [...collapsed.values()] satisfies readonly ListedModel[];
}

/** The listed model `model` names: by its id, its family alias, or the id of one of its effort levels. */
export function findListed({ model, listed }: { model: ModelId; listed: readonly ListedModel[] }) {
  return (
    listed.find(entry => entry.id === model) ??
    listed.find(entry => entry.family === model) ??
    listed.find(entry => Object.values(entry.variants ?? {}).includes(model))
  );
}

/** The levels a model has, lowest first; undefined when its list does not tie levels to it. */
export function variantEfforts(model: ListedModel | undefined) {
  const variants = model?.variants;
  return variants === undefined ? undefined : EFFORTS.filter(effort => variants[effort] !== undefined);
}

/**
 * The request as the tool takes it: for a model with a row per level, the id of the picked row (or of the preferred
 * one) and no separate effort. A level asked of the default model picks that model's row.
 */
export function withEffortVariant({
  request,
  listed,
  defaultModel
}: {
  request: AgentRequest;
  listed: readonly ListedModel[];
  defaultModel: ModelId | undefined;
}) {
  const asked = request.model ?? (request.effort === undefined ? undefined : defaultModel);
  const entry =
    asked === undefined
      ? undefined
      : findListed({
          model: asked,
          listed
        });
  const variants = entry?.variants;
  if (asked === undefined || variants === undefined) {
    return request;
  }

  const picked = request.effort === undefined ? undefined : variants[request.effort];
  // A stored id that already names a level stands until another level is picked
  const exact = Object.values(variants).includes(asked) ? asked : undefined;
  const preferred = [...PREFERRED_LEVELS, ...EFFORTS].map(effort => variants[effort]).find(id => id !== undefined);
  return {
    ...request,
    model: picked ?? exact ?? preferred,
    effort: undefined
  } satisfies AgentRequest;
}
