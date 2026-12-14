// VS Code's Chat model picker, which no API describes: what it keeps on disk about each model, and its rules for which
// models it shows and in what order (read from VS Code 1.149's workbench).
import { z } from "zod";

/** The keys of VS Code's own state storage that the picker is built from. */
export const CHAT_PICKER_KEYS = {
  MODELS: "chat.cachedLanguageModels.v2",
  VISIBILITY: "chatModelVisibility",
  PINNED: "chatModelPinned"
} as const;

/** The vendor the picker puts first. */
const BUILT_IN_VENDOR = "copilot";
/** The model the picker never lets the user hide. */
const ALWAYS_SHOWN = `${BUILT_IN_VENDOR}/auto`;
const VERSION = /(\d+(?:\.\d+)*)/;

const cachedModelsSchema = z.array(
  z.object({
    identifier: z.string(),
    metadata: z.object({
      vendor: z.string(),
      id: z.string(),
      isUserSelectable: z.boolean().optional(),
      targetChatSessionType: z.string().optional(),
      isDefaultForLocation: z.record(z.string(), z.boolean()).optional()
    })
  })
);
const visibilitySchema = z.object({ hiddenModels: z.array(z.string()) });
const pinnedSchema = z.array(z.string());
/** What a model object carries beside the typed API. */
const capabilitiesSchema = z.object({ capabilities: z.object({ supportsToolCalling: z.boolean() }) });

function parsed<T>({ text, schema, fallback }: { text: string | undefined; schema: z.ZodType<T>; fallback: T }) {
  if (text === undefined) {
    return fallback;
  }

  try {
    return schema.safeParse(JSON.parse(text)).data ?? fallback;
  } catch {
    return fallback;
  }
}

export interface PickerModel {
  readonly vendor: string;
  readonly vendorName: string;
  readonly id: string;
  readonly name: string;
}

function keyOf({ vendor, id }: { vendor: string; id: string }) {
  return `${vendor}/${id}`;
}

/** Names in the picker's order: by their words, and the higher version first. */
function byName({ first, second }: { first: string; second: string }) {
  const left = first.split(VERSION);
  const right = second.split(VERSION);
  for (const [index, part] of left.slice(0, right.length).entries()) {
    const other = right[index] ?? "";
    const isVersion = index % 2 === 1;
    const order = isVersion ? other.localeCompare(part, undefined, { numeric: true }) : part.localeCompare(other);
    if (order !== 0) {
      return order;
    }
  }
  return left.length - right.length;
}

/**
 * The picker as VS Code's storage (`read` gives a key's value) describes it. A model the storage says nothing of is
 * shown, as one that just appeared.
 */
export function chatPicker(read: (key: string) => string | undefined) {
  const cached = new Map(
    parsed({
      text: read(CHAT_PICKER_KEYS.MODELS),
      schema: cachedModelsSchema,
      fallback: []
    }).map(entry => [keyOf(entry.metadata), entry])
  );
  const hidden = new Set(
    parsed({
      text: read(CHAT_PICKER_KEYS.VISIBILITY),
      schema: visibilitySchema,
      fallback: {
        hiddenModels: []
      }
    }).hiddenModels
  );
  const pinned = new Set(
    parsed({
      text: read(CHAT_PICKER_KEYS.PINNED),
      schema: pinnedSchema,
      fallback: []
    })
  );
  function identifierOf(model: PickerModel) {
    return cached.get(keyOf(model))?.identifier ?? keyOf(model);
  }

  return {
    /** Whether the panel's picker lists it: selectable, for local chats, able to use tools, and not hidden. */
    isShown(model: PickerModel) {
      const metadata = cached.get(keyOf(model))?.metadata;
      const isForPicking = metadata?.isUserSelectable !== false && metadata?.targetChatSessionType === undefined;
      const isUsingTools = capabilitiesSchema.safeParse(model).data?.capabilities.supportsToolCalling !== false;
      const identifier = identifierOf(model);
      const isHidden = hidden.has(identifier) && identifier !== ALWAYS_SHOWN;
      return isForPicking && isUsingTools && !isHidden;
    },
    isDefault: (model: PickerModel) => cached.get(keyOf(model))?.metadata.isDefaultForLocation?.["panel"] === true,
    /** Copilot first, then the vendors by name; in each, the pinned models and then the rest, by name. */
    compare(first: PickerModel, second: PickerModel) {
      return (
        Number(second.vendor === BUILT_IN_VENDOR) - Number(first.vendor === BUILT_IN_VENDOR) ||
        first.vendorName.localeCompare(second.vendorName) ||
        Number(pinned.has(identifierOf(second))) - Number(pinned.has(identifierOf(first))) ||
        byName({
          first: first.name,
          second: second.name
        })
      );
    }
  };
}
